// Retour du checker sur la production (finitions W9) : clé API refusée par le relais et le service, connexion qui ne
// révèle pas les invités, données de route malformées, e-mail non textuel, bêta fermée par défaut hors local.
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { adresseInvitee } from "../service/src/connexion";
import { crediter } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { relayer } from "../ui/web/worker/worker";

type Envoi = { to: string; subject: string; text: string };

function service(extra: Partial<Env> = {}) {
  const db = d1Simule();
  const envois: Envoi[] = [];
  const env = { DB: db, BETA_FERMEE: "oui", EMAIL: { send: async (m: Envoi) => { envois.push(m); return { messageId: "m1" }; } }, ...extra } as unknown as Env;
  const s = creerService((() => { throw new Error("aucun appel sortant attendu"); }) as unknown as typeof fetch);
  const poster = (chemin: string, corps: unknown, entetes: Record<string, string> = {}) =>
    s.fetch(new Request(`http://service${chemin}`, { method: "POST", headers: { "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) }), env);
  return { db, env, envois, poster, s };
}

describe("1. clé API : jamais vers le service", () => {
  test("le service refuse x-api-key et toute valeur sk-ant- dans un en-tête (400)", async () => {
    const { poster, envois } = service();
    for (const e of [{ "x-api-key": "n-importe-quoi" }, { authorization: "Bearer sk-ant-api03-abcdefghijklmnopqrstu" }, { "x-autre": "sk-ant-oat01-abcdefghijklmnop" }]) {
      const r = await poster("/v1/connexion", { email: "a@b.fr" }, e);
      expect(r.status).toBe(400);
      const j = (await r.json()) as { erreur: { code: string; message: string } };
      expect(j.erreur.code).toBe("cle-api");
      expect(j.erreur.message).not.toContain("sk-ant");
    }
    expect(envois).toEqual([]);
  });
  test("le relais refuse de même, sans joindre le service", async () => {
    const vrai = globalThis.fetch;
    let appels = 0;
    globalThis.fetch = (async () => { appels++; return new Response("{}"); }) as typeof fetch;
    try {
      for (const e of [{ "x-api-key": "k" }, { authorization: "Bearer sk-ant-api03-abcdefghijklmnopqrstu" }]) {
        const req = new Request("https://studio.exemple/v1/claude/storyboard", { method: "POST", body: "{}", headers: e });
        const r = await relayer(req, { ASSETS: { fetch: async () => new Response() }, SERVICE_URL: "https://service.exemple", RELAIS_JETON: "secret" }, new URL(req.url));
        expect(r.status).toBe(400);
        expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe("cle-api");
      }
      expect(appels).toBe(0);
    } finally { globalThis.fetch = vrai; }
  });
});

describe("2. connexion : un invité ne se distingue pas d'un autre", () => {
  test("même réponse 200 pour une adresse invitée et une adresse inconnue ; seul l'invité reçoit un mail", async () => {
    const { db, envois, poster } = service();
    db.sqlite.run("INSERT INTO invites (email, cree) VALUES ('alexis@morain.fr', '2026-12-15')");
    const a = await poster("/v1/connexion", { email: "alexis@morain.fr" });
    const b = await poster("/v1/connexion", { email: "inconnu@exemple.fr" });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await b.text()).toBe(await a.text());
    expect(envois.map((e) => e.to)).toEqual(["alexis@morain.fr"]);
  });
  test("la réponse annonce « si cette adresse est invitée »", async () => {
    const { poster } = service();
    const j = (await (await poster("/v1/connexion", { email: "x@exemple.fr" })).json()) as { ok: boolean; message: string };
    expect(j.ok).toBe(true);
    expect(j.message).toMatch(/^Si cette adresse peut se connecter à ce service, un lien de connexion part/);
  });
  test("les limites par adresse et par IP jouent avant l'invitation : 429 pour une adresse inconnue aussi", async () => {
    const { poster } = service();
    const ip = { "cf-connecting-ip": "203.0.113.9" };
    for (let i = 0; i < 3; i++) expect((await poster("/v1/connexion", { email: "inconnu@exemple.fr" }, ip)).status).toBe(200);
    expect((await poster("/v1/connexion", { email: "inconnu@exemple.fr" }, ip)).status).toBe(429);
    for (let i = 0; i < 7; i++) expect((await poster("/v1/connexion", { email: `a${i}@exemple.fr` }, ip)).status).toBe(200);
    expect((await poster("/v1/connexion", { email: "zz@exemple.fr" }, ip)).status).toBe(429);
  });
  test("un lien déjà parti n'ouvre pas de compte si l'adresse a été retirée des invités entre-temps", async () => {
    const { db, envois, poster } = service();
    db.sqlite.run("INSERT INTO invites (email, cree) VALUES ('p@exemple.fr', '2026-12-15')");
    await poster("/v1/connexion", { email: "p@exemple.fr" });
    const jeton = /jeton=([0-9a-f]{64})/.exec(envois[0].text)![1];
    db.sqlite.run("DELETE FROM invites");
    expect((await poster("/v1/connexion/verifier", { jeton })).status).toBe(401);
    expect(db.sqlite.query("SELECT COUNT(*) AS n FROM comptes").get()).toEqual({ n: 0 });
  });
});

describe("3. données de route malformées : un message à nous", () => {
  async function connecte() {
    const s = service({ ENV: "local", BETA_FERMEE: undefined, ANTHROPIC_API_KEY: "sk-org" });
    await s.poster("/v1/connexion", { email: "client@exemple.fr" });
    const mail = s.db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string };
    const v = (await (await s.poster("/v1/connexion/verifier", { jeton: /jeton=([0-9a-f]{64})/.exec(mail.corps)![1] })).json()) as { session: string };
    await crediter(s.db, "client@exemple.fr", 20, "t");
    return { ...s, session: v.session };
  }
  const MOTIFS_JS = /Cannot read|undefined|is not a function|is not iterable|TypeError|null|\.map|\.join|\.length/;
  test("storyboard, retouche et libre : jamais le texte d'une exception JS, jamais de 500", async () => {
    const s = await connecte();
    const mauvaises: unknown[] = [{}, [], { etude: 5 }, { etude: null, brief: 3 }, { scene: "x", demande: [] }, { options: "x" }, { etude: { textes: 7, captures: "x" } }];
    for (const route of ["storyboard", "retouche", "libre"]) {
      for (const donnees of mauvaises) {
        const r = await s.poster(`/v1/claude/${route}`, { donnees, idempotence: `cle-${route}-${Math.random().toString(36).slice(2)}` }, { authorization: `Bearer ${s.session}` });
        expect(r.status).toBeLessThan(500);
        if (r.status === 400) expect(((await r.json()) as { erreur: { message: string } }).erreur.message).not.toMatch(MOTIFS_JS);
      }
    }
    expect((s.db.sqlite.query("SELECT COUNT(*) AS n FROM appels WHERE etat <> 'echec'").get() as { n: number }).n).toBe(0);
  });
  test("données qui font échouer la construction du prompt : message fixe, la cause va au journal d'erreurs du Worker", async () => {
    const s = await connecte();
    const r = await s.poster("/v1/claude/storyboard", { donnees: { etude: 5 }, idempotence: "cle-malformee-1" }, { authorization: `Bearer ${s.session}` });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erreur: { message: string } }).erreur.message).toBe("Données invalides pour la route storyboard : vérifiez les données envoyées.");
  });
});

describe("4. e-mail : une chaîne, rien d'autre", () => {
  test("connexion et demande d'invitation : 400 pour un nombre, un tableau, un objet, un booléen, null", async () => {
    const { poster } = service();
    for (const email of [12, ["a@b.fr"], { toString: "a@b.fr" }, true, null]) {
      expect((await poster("/v1/connexion", { email })).status).toBe(400);
      expect((await poster("/v1/beta", { email, systeme: "mac", langue: "fr" })).status).toBe(400);
    }
  });
});

describe("5. bêta fermée par défaut hors local", () => {
  test("variable absente hors local : fermée ; « non » explicite : ouverte ; local : ouverte sauf « oui »", async () => {
    const db = d1Simule();
    const e = (x: Partial<Env>) => ({ DB: db, ...x }) as unknown as Env;
    expect(await adresseInvitee(e({}), "a@b.fr")).toBe(false);
    expect(await adresseInvitee(e({ BETA_FERMEE: "peut-etre" }), "a@b.fr")).toBe(false);
    expect(await adresseInvitee(e({ BETA_FERMEE: "oui" }), "a@b.fr")).toBe(false);
    expect(await adresseInvitee(e({ BETA_FERMEE: "non" }), "a@b.fr")).toBe(true);
    expect(await adresseInvitee(e({ ENV: "local" }), "a@b.fr")).toBe(true);
    expect(await adresseInvitee(e({ ENV: "local", BETA_FERMEE: "oui" }), "a@b.fr")).toBe(false);
    db.sqlite.run("INSERT INTO invites (email, cree) VALUES ('a@b.fr', 'x')");
    expect(await adresseInvitee(e({}), "A@B.fr")).toBe(true);
  });
  test("le déploiement de production pose bien une valeur explicite", async () => {
    const t = await Bun.file(`${import.meta.dir}/../service/${["wran", "gler"].join("")}.production.jsonc`).text();
    expect(t).toMatch(/"BETA_FERMEE":\s*"oui"/);
  });
});
