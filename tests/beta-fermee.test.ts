// Bêta fermée, mail par Email Sending et IP du client derrière le relais du studio (lot W9). D1 simulé.
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { ipDuClient } from "../service/src/ip-client";
import { envoyerMail } from "../service/src/connexion";
import type { Env } from "../service/src/config";

type Envoi = { from: { email: string; name: string }; to: string; subject: string; text: string; html?: string };

function service(extra: Partial<Env> = {}) {
  const db = d1Simule();
  const envois: Envoi[] = [];
  const env = { DB: db, BETA_FERMEE: "oui", EMAIL: { send: async (m: Envoi) => { envois.push(m); return { messageId: "m1" }; } }, ...extra } as unknown as Env;
  const s = creerService((() => { throw new Error("aucun appel sortant attendu"); }) as unknown as typeof fetch);
  const connexion = (email: string, entetes: Record<string, string> = {}) =>
    s.fetch(new Request("http://service/v1/connexion", { method: "POST", headers: { "content-type": "application/json", ...entetes }, body: JSON.stringify({ email }) }), env);
  return { db, env, envois, connexion };
}

describe("bêta fermée", () => {
  test("adresse non invitée : même 200 qu'un invité (pas de 403), aucun mail ; la ligne compte dans les limites", async () => {
    const { db, envois, connexion } = service();
    const r = await connexion("inconnu@exemple.fr");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { message: string }).message).toMatch(/^Si cette adresse peut se connecter à ce service/);
    expect(envois).toEqual([]);
    expect(db.sqlite.query("SELECT COUNT(*) AS n FROM liens").get()).toEqual({ n: 1 }); // compté, jamais utilisable : aucun mail n'a porté son jeton
  });

  test("adresse invitée (casse libre) : le mail part par le binding EMAIL, de l'expéditeur MotionStudio", async () => {
    const { db, envois, connexion } = service();
    db.sqlite.run("INSERT INTO invites (email, cree) VALUES ('alexis@morain.fr', '2026-12-15')");
    const r = await connexion("Alexis@Morain.fr");
    expect(r.status).toBe(200);
    expect(envois).toHaveLength(1);
    expect(envois[0].to).toBe("Alexis@Morain.fr");
    expect(envois[0].from).toEqual({ email: "motionstudio@saasradar.fr", name: "MotionStudio" });
    expect(envois[0].text).toMatch(/jeton=[0-9a-f]{64}/);
    expect(envois[0].html).toMatch(/jeton=[0-9a-f]{64}/); // la version habillée à la charte part avec le texte (src/mails.ts)
    expect(envois[0].subject).toBe("Votre lien de connexion à MotionStudio");
  });

  test("temps de réponse : la réponse n'attend ni la vérification d'invitation ni l'envoi (ctx.waitUntil)", async () => {
    const { db, env } = service();
    db.sqlite.run("INSERT INTO invites (email, cree) VALUES ('alexis@morain.fr', '2026-12-15')");
    let liberer = () => {};
    const bloque = new Promise<void>((r) => { liberer = r; });
    const envois: string[] = [];
    (env as unknown as { EMAIL: unknown }).EMAIL = { send: async (m: { to: string }) => { await bloque; envois.push(m.to); return { messageId: "m" }; } };
    const differes: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => { differes.push(p); }, passThroughOnException: () => {} };
    const s = creerService((() => { throw new Error("aucun appel sortant attendu"); }) as unknown as typeof fetch);
    const demande = (email: string) => s.fetch(new Request("http://service/v1/connexion", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }) }), env, ctx as unknown as ExecutionContext);
    for (const email of ["alexis@morain.fr", "inconnu@exemple.fr"]) expect((await demande(email)).status).toBe(200); // rendue malgré l'envoi bloqué
    expect(differes).toHaveLength(2); // même travail différé pour un invité et un inconnu
    expect(envois).toEqual([]);
    liberer();
    await Promise.all(differes);
    expect(envois).toEqual(["alexis@morain.fr"]);
  });

  test("sans BETA_FERMEE (local, tests) : tout le monde peut demander un lien", async () => {
    const { envois, connexion } = service({ BETA_FERMEE: undefined, ENV: "local" });
    expect((await connexion("n-importe@exemple.fr")).status).toBe(200);
    expect(envois).toEqual([]); // local : mail simulé en base, pas de binding
  });

  test("hors local sans binding EMAIL : l'envoi échoue franchement", async () => {
    const { env } = service({ EMAIL: undefined });
    await expect(envoyerMail(env, "a@b.fr", "o", "c")).rejects.toThrow(/EMAIL/);
  });
});

describe("IP du client derrière le relais", () => {
  const req = (e: Record<string, string>) => new Request("http://service/x", { headers: e });
  test("sans secret côté service : x-ms-ip-client est ignoré", () => {
    expect(ipDuClient({} as Env, req({ "cf-connecting-ip": "9.9.9.9", "x-ms-relais": "s", "x-ms-ip-client": "1.2.3.4" }))).toBe("9.9.9.9");
  });
  test("secret juste : l'IP du visiteur est crue ; secret faux ou absent : celle de cf-connecting-ip", () => {
    const env = { RELAIS_JETON: "secret-long" } as Env;
    expect(ipDuClient(env, req({ "cf-connecting-ip": "9.9.9.9", "x-ms-relais": "secret-long", "x-ms-ip-client": "1.2.3.4" }))).toBe("1.2.3.4");
    expect(ipDuClient(env, req({ "cf-connecting-ip": "9.9.9.9", "x-ms-relais": "faux", "x-ms-ip-client": "1.2.3.4" }))).toBe("9.9.9.9");
    expect(ipDuClient(env, req({ "cf-connecting-ip": "9.9.9.9", "x-ms-ip-client": "1.2.3.4" }))).toBe("9.9.9.9");
    expect(ipDuClient(env, req({ "x-ms-relais": "secret-long", "x-ms-ip-client": "pas une ip !" }))).toBe("");
  });
});

describe("avis d'une demande d'invitation", () => {
  const demande = (s: ReturnType<typeof service>, corps: Record<string, unknown>) => creerService((() => { throw new Error("aucun appel sortant"); }) as unknown as typeof fetch)
    .fetch(new Request("http://service/v1/beta", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) }), s.env);

  test("une nouvelle adresse prévient Alexis par mail (texte seul, un seul)", async () => {
    const s = service();
    expect((await demande(s, { email: "Nouveau@Exemple.fr", systeme: "windows", usage: "Un film pour mon atelier", langue: "fr" })).status).toBe(200);
    expect(s.envois).toHaveLength(1);
    expect(s.envois[0].to).toBe("alexis@morain.fr");
    expect(s.envois[0].subject).toBe("Demande d'invitation à la bêta MotionStudio");
    expect(s.envois[0].text).toContain("nouveau@exemple.fr");
    expect(s.envois[0].text).toContain("windows");
    expect(s.envois[0].text).toContain("Un film pour mon atelier");
    expect(s.envois[0].text).toContain("admin.ts inviter nouveau@exemple.fr --distant");
  });
  test("la même adresse qui redemande : aucun second mail", async () => {
    const s = service();
    await demande(s, { email: "a@exemple.fr", systeme: "mac", langue: "fr" });
    await demande(s, { email: "a@exemple.fr", systeme: "mac", langue: "fr", usage: "plus précis" });
    expect(s.envois).toHaveLength(1);
  });
  test("le champ piège (robot) : rien n'est envoyé", async () => {
    const s = service();
    expect((await demande(s, { email: "robot@exemple.fr", site_web: "http://spam" })).status).toBe(200);
    expect(s.envois).toEqual([]);
  });
  test("un envoi qui échoue ne fait pas échouer la demande", async () => {
    const s = service({ EMAIL: { send: async () => { throw new Error("panne"); } } as unknown as Env["EMAIL"] });
    expect((await demande(s, { email: "b@exemple.fr", systeme: "mac", langue: "en" })).status).toBe(200);
  });
});
