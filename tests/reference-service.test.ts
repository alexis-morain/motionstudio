// Lot W8 : film de référence par lien (POST /v1/reference), avec un faux conteneur (la fonction `telecharger` injectée).
// Vidéo en R2 (mémoire), grand livre (0 crédit, coût estimé, limite par heure, rejeu, remboursement), échecs classés,
// garde d'adresses, purge à 24 h. Le vrai conteneur se vérifie à part (docs/sessions/lot-w8.md).
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import { purgerEtudes } from "../service/src/etude";
import { coutConteneur, telechargerParConteneur, type Telechargement } from "../service/src/reference";
import { LIMITE_HEURE_REFERENCE, type Env } from "../service/src/config";
import type { Echec } from "../src/reference/echecs";

const VIDEO = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...new TextEncoder().encode("mp42"), ...Array.from({ length: 4000 }, (_, i) => i % 251)]);
const flux = (o: Uint8Array) => new Blob([o]).stream() as ReadableStream<Uint8Array>;
const bonne = (o: Uint8Array = VIDEO, duree = 42.5): Telechargement => ({ ok: true, corps: flux(o), taille: o.byteLength, duree });
const mauvaise = (sortie: string, extra: Partial<Echec> = {}): Telechargement => ({ ok: false, echec: { sortie, code: 1, delai: false, ...extra } });

async function preparer(telecharger: (url: string) => Promise<Telechargement>) {
  const db = d1Simule();
  const etudes = r2Memoire();
  const env: Env = { DB: db, ENV: "local", CREDITS_OFFERTS: "0", ETUDES: etudes as unknown as R2Bucket };
  const appelsConteneur: string[] = [];
  const service = creerService(undefined, { telechargerReference: async (_e, url) => { appelsConteneur.push(url); return telecharger(url); } });
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env);
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, {
    method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) },
  });
  const session = async (email: string) => {
    await post("/v1/connexion", { email });
    const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
    return ((await (await post("/v1/connexion/verifier", { jeton })).json()) as { session: string }).session;
  };
  const s = await session("client@exemple.fr");
  await crediter(db, "client@exemple.fr", 5, "depart");
  const lire = (chemin: string, ses = s) => appeler(chemin, { headers: { authorization: `Bearer ${ses}` } });
  const demander = (url: string, idempotence = "ref-0001") => post("/v1/reference", { url, idempotence }, s);
  const appels = () => db.sqlite.query("SELECT route, etat, credits, cout_usd, erreur FROM appels WHERE route = 'reference' ORDER BY rowid").all() as { route: string; etat: string; credits: number; cout_usd: number; erreur: string | null }[];
  const solde = () => (db.sqlite.query("SELECT solde FROM comptes").get() as { solde: number }).solde;
  return { db, env, etudes, post, lire, session: s, autreSession: session, demander, appels, solde, appelsConteneur };
}
type Ok = { id: string; fichier: string; taille: number; duree: number; secondes: number; credits: { debites: number; solde: number }; rejoue?: boolean };

describe("téléchargement réussi", () => {
  test("vidéo en R2, lisible par le compte, 0 crédit, appel au grand livre avec son coût", async () => {
    const c = await preparer(async () => bonne());
    const rep = await c.demander("https://www.youtube.com/watch?v=jNQXAC9IVRw");
    expect(rep.status).toBe(200);
    const j = await rep.json() as Ok;
    expect(j).toMatchObject({ id: "ref-0001", fichier: "reference.mp4", taille: VIDEO.byteLength, duree: 42.5, credits: { debites: 0, solde: 5 } });
    const g = await c.lire(`/v1/reference/${j.id}/reference.mp4`);
    expect(g.status).toBe(200);
    expect(g.headers.get("content-type")).toBe("video/mp4");
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(VIDEO);
    const [a] = c.appels();
    expect(a).toMatchObject({ route: "reference", etat: "fait", credits: 0 });
    expect(a.cout_usd).toBeGreaterThan(0);
    expect(a.cout_usd).toBeLessThan(0.01);
    expect(c.solde()).toBe(5);
  });

  test("rejeu : même clé, un seul téléchargement", async () => {
    const c = await preparer(async () => bonne());
    await c.demander("https://exemple.fr/v.mp4");
    const rep = await c.demander("https://exemple.fr/v.mp4");
    expect(((await rep.json()) as Ok).rejoue).toBe(true);
    expect(c.appelsConteneur.length).toBe(1);
  });

  test("Vimeo : le conteneur reçoit le lecteur, pas la page qui exige un compte", async () => {
    const c = await preparer(async () => bonne());
    await c.demander("https://vimeo.com/57733101");
    expect(c.appelsConteneur).toEqual(["https://player.vimeo.com/video/57733101"]);
  });

  test("la vidéo d'un autre compte ne se lit pas", async () => {
    const c = await preparer(async () => bonne());
    await c.demander("https://exemple.fr/v.mp4");
    const autre = await c.autreSession("autre@exemple.fr");
    expect((await c.lire("/v1/reference/ref-0001/reference.mp4", autre)).status).toBe(404);
  });

  test("fichier ou clé invalide, sans session", async () => {
    const c = await preparer(async () => bonne());
    expect((await c.lire("/v1/reference/ref-0001/autre.mp4")).status).toBe(400);
    expect((await c.lire("/v1/reference/x/reference.mp4")).status).toBe(400);
    expect((await c.post("/v1/reference", { url: "https://exemple.fr/v.mp4", idempotence: "ref-0001" })).status).toBe(401);
  });
});

describe("échecs classés", () => {
  const cas: [string, Telechargement, number, string][] = [
    ["bloque", mauvaise("ERROR: [youtube] abc: Sign in to confirm you're not a bot."), 422, "protection contre les robots"],
    ["prive", mauvaise("ERROR: [vimeo] 5: The web client only works when logged-in."), 422, "privée ou demande un compte"],
    ["trop-long", mauvaise("[download] X does not pass filter (duration<=?180), skipping .."), 413, "dépasse 3 minutes"],
    ["introuvable", mauvaise("ERROR: [generic] 404: Unable to download webpage: HTTP Error 404: Not Found"), 422, "Aucune vidéo trouvée"],
    ["autre", mauvaise("ERROR: inédit"), 502, "a échoué"],
  ];
  for (const [classe, t, statut, texte] of cas) {
    test(classe, async () => {
      const c = await preparer(async () => t);
      const rep = await c.demander("https://exemple.fr/v");
      expect(rep.status).toBe(statut);
      const j = await rep.json() as { erreur: { code: string; message: string } };
      expect(j.erreur.code).toBe(classe);
      expect(j.erreur.message).toContain(texte);
      expect(j.erreur.message).toContain("exemple.fr");
      expect(j.erreur.message).toMatch(/Aucun crédit débité \(solde : 5\)\.$/);
      expect(c.appels()[0]).toMatchObject({ etat: "echec", credits: 0 });
      // La sortie de yt-dlp (sans paramètres d'adresse) est gardée au journal pour le diagnostic.
      expect(c.appels()[0].erreur).toContain("yt-dlp : ");
      expect(c.appels()[0].erreur).toContain((t as { echec: Echec }).echec.sortie.slice(0, 20));
      expect(c.etudes.objets.size).toBe(0);
      expect(c.solde()).toBe(5);
    });
  }

  test("délai dépassé dans le conteneur : trop long", async () => {
    const c = await preparer(async () => mauvaise("", { code: -1, delai: true }));
    expect(((await (await c.demander("https://exemple.fr/v")).json()) as { erreur: { code: string } }).erreur.code).toBe("trop-long");
  });

  test("vidéo trop lourde ou trop longue annoncée par le conteneur : refusée, rien en R2", async () => {
    const lourde = await preparer(async () => ({ ok: true, corps: flux(VIDEO), taille: 151 * 1048576, duree: 60 }));
    expect((await lourde.demander("https://exemple.fr/v")).status).toBe(413);
    const longue = await preparer(async () => bonne(VIDEO, 400));
    expect((await longue.demander("https://exemple.fr/v")).status).toBe(413);
    expect(lourde.etudes.objets.size + longue.etudes.objets.size).toBe(0);
  });

  test("conteneur indisponible : 502, appel remboursé, on peut relancer avec la même clé", async () => {
    let n = 0;
    const c = await preparer(async () => { if (n++ === 0) throw new Error("le conteneur n'a pas répondu en 40 s"); return bonne(); });
    const rep = await c.demander("https://exemple.fr/v");
    expect(rep.status).toBe(502);
    expect(((await rep.json()) as { erreur: { code: string; message: string } }).erreur.message).toContain("importez le fichier");
    expect((await c.demander("https://exemple.fr/v")).status).toBe(200);
  });

  test("délai du service : 504", async () => {
    const c = await preparer(async () => { throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); });
    const rep = await c.demander("https://exemple.fr/v");
    expect(rep.status).toBe(504);
    expect(((await rep.json()) as { erreur: { code: string } }).erreur.code).toBe("lent");
  });
});

describe("garde", () => {
  for (const url of ["http://127.0.0.1/v.mp4", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/v", "ftp://exemple.fr/v.mp4", "https://utilisateur:mdp@exemple.fr/v", "pas une adresse"]) {
    test(`refuse ${url}`, async () => {
      const c = await preparer(async () => bonne());
      // ENV « local » permet la boucle locale pour les essais : la garde se vérifie en production.
      c.env.ENV = "production";
      const rep = await c.demander(url);
      expect(rep.status).toBe(400);
      expect(c.appelsConteneur.length).toBe(0);
      expect(c.appels().length).toBe(0);
    });
  }
  test("clé d'idempotence invalide", async () => {
    const c = await preparer(async () => bonne());
    expect((await c.demander("https://exemple.fr/v", "x")).status).toBe(400);
  });
  test(`limite de ${LIMITE_HEURE_REFERENCE} téléchargements par heure`, async () => {
    const c = await preparer(async () => bonne());
    for (let i = 0; i < LIMITE_HEURE_REFERENCE; i++) expect((await c.demander("https://exemple.fr/v", `ref-limite-${i}`)).status).toBe(200);
    const rep = await c.demander("https://exemple.fr/v", "ref-limite-trop");
    expect(rep.status).toBe(429);
    expect(((await rep.json()) as { erreur: { code: string } }).erreur.code).toBe("trop-de-demandes");
  });
  test("plafond de dépense du jour du compte", async () => {
    const c = await preparer(async () => bonne());
    c.env.PLAFOND_JOUR_COMPTE_USD = "0.0001";
    const rep = await c.demander("https://exemple.fr/v");
    expect(rep.status).toBe(429);
    expect(((await rep.json()) as { erreur: { code: string } }).erreur.code).toBe("plafond-jour");
  });
  test("stockage absent", async () => {
    const c = await preparer(async () => bonne());
    c.env.ETUDES = undefined;
    expect((await c.demander("https://exemple.fr/v")).status).toBe(503);
  });
});

describe("purge à 24 h", () => {
  test("les vidéos de référence de plus de 24 h partent avec les fichiers d'étude", async () => {
    const c = await preparer(async () => bonne());
    await c.demander("https://exemple.fr/v");
    await c.etudes.put("etudes/x/y/logo.png", new Uint8Array([1]));
    expect(await purgerEtudes(c.env, new Date(Date.now() + 23 * 3600_000))).toBe(0);
    expect(await purgerEtudes(c.env, new Date(Date.now() + 25 * 3600_000))).toBe(2);
    expect(c.etudes.objets.size).toBe(0);
  });
});

describe("coût estimé", () => {
  test("une minute de conteneur coûte moins d'un demi-millième de dollar", () => {
    expect(coutConteneur(60)).toBeGreaterThan(0.0003);
    expect(coutConteneur(60)).toBeLessThan(0.0005);
    expect(coutConteneur(60, 50e6)).toBeGreaterThan(coutConteneur(60));
  });
});

describe("conteneur lancé à la main (REFERENCE_URL, local)", () => {
  const faux = Bun.serve({
    hostname: "127.0.0.1", port: 0, async fetch(req) {
      const { url } = await req.json() as { url: string };
      if (url.includes("ok")) return new Response(VIDEO, { headers: { "content-type": "video/mp4", "x-duree": "12.5" } });
      return Response.json({ echec: { sortie: "ERROR: Unsupported URL", code: 1, delai: false } }, { status: 422 });
    },
  });
  const env = { ENV: "local", REFERENCE_URL: `http://127.0.0.1:${faux.port}` } as Env;
  test("la vidéo", async () => {
    const t = await telechargerParConteneur(env, "https://exemple.fr/ok");
    expect(t.ok).toBe(true);
    if (t.ok) { expect(t.taille).toBe(VIDEO.byteLength); expect(t.duree).toBe(12.5); expect(new Uint8Array(await new Response(t.corps).arrayBuffer())).toEqual(VIDEO); }
  });
  test("l'échec de yt-dlp", async () => {
    const t = await telechargerParConteneur(env, "https://exemple.fr/non");
    expect(t).toMatchObject({ ok: false, echec: { sortie: "ERROR: Unsupported URL", code: 1, delai: false } });
  });
  test("sans conteneur ni binding : erreur", async () => {
    await expect(telechargerParConteneur({ ENV: "production", REFERENCE_URL: env.REFERENCE_URL } as Env, "https://exemple.fr/ok")).rejects.toThrow("conteneur absent");
  });
});
