// Sauvegarde R2 des projets web (lot W3, décision W-3, plan 11.6) : logique de synchronisation (fichiers changés
// seulement, retraits, restauration après effacement) et routes du service contre un R2 simulé par Miniflare
// (getPlatformProxy de wrangler, aucun compte, rien d'envoyé). D1 simulé sur bun:sqlite comme tests/service.test.ts.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { purgerProjets } from "../service/src/projets";
import type { Env } from "../service/src/config";
import { clientHttp, empreinte, restaurer, restaurerAbsents, sauvegarder, type CacheEmpreintes, type ClientSauvegarde } from "../src/stockage/sauvegarde";
import { stockageMemoire } from "../src/stockage/stockage";

const RACINE = join(import.meta.dir, "..");

// R2 simulé (Miniflare de wrangler 4.171.1), lancé une fois pour le fichier (environ 6 s).
let proxy: { env: { SAUVEGARDES: R2Bucket }; dispose: () => Promise<void> };
beforeAll(async () => {
  const { getPlatformProxy } = await import(join(RACINE, "service/node_modules/wrangler"));
  proxy = await getPlatformProxy({ configPath: join(RACINE, "service/wrangler.jsonc"), persist: false });
}, 60_000);
afterAll(async () => { await proxy?.dispose(); });

// Sous Bun, le corps en flux d'un objet lu par le mandataire de Miniflare casse sa connexion (« dispatcher.close is not
// a function ») : le test lit l'objet en entier avant de le rendre. Le Worker réel garde le flux.
function sansFlux(b: R2Bucket): R2Bucket {
  return new Proxy(b, {
    get(cible, nom) {
      if (nom !== "get") return Reflect.get(cible, nom).bind(cible);
      return async (cle: string) => {
        const o = await cible.get(cle);
        if (!o) return null;
        const octets = await o.arrayBuffer();
        return { key: o.key, size: o.size, customMetadata: o.customMetadata, body: new Blob([octets]).stream(), arrayBuffer: async () => octets };
      };
    },
  });
}

async function preparer(o: { place?: string } = {}) {
  // Préfixe de compte neuf à chaque test : le R2 simulé est partagé par le fichier.
  const db = d1Simule();
  const env: Env = { DB: db, ENV: "local", ANTHROPIC_API_KEY: "sk-organisation", SAUVEGARDES: sansFlux(proxy.env.SAUVEGARDES), ...(o.place ? { PLACE_MAX_COMPTE_MO: o.place } : {}) };
  const service = creerService();
  const f = ((u: string, i?: RequestInit) => service.fetch(new Request(u, i), env)) as unknown as typeof fetch;
  const post = (chemin: string, corps: unknown) => f(`http://service${chemin}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  const email = `c${crypto.randomUUID().slice(0, 8)}@exemple.fr`;
  await post("/v1/connexion", { email });
  const mail = db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string };
  const jeton = /jeton=([0-9a-f]{64})/.exec(mail.corps)![1];
  const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  return { env, f, session, client: clientHttp("http://service", session, f) };
}

async function projetExemple(nom = "film-a") {
  const s = stockageMemoire();
  await s.ecrire(nom, "storyboard.json", '{"scenes":[]}');
  await s.ecrire(nom, "voix/01.wav", new Uint8Array(2000).fill(7));
  await s.ecrire(nom, "film.mp4", new Uint8Array(5000).fill(3));
  await s.ecrire(nom, "travail.log", "journal");
  return s;
}

describe("sauvegarde : jamais de clé Anthropic au service (plan 11.5, retour du checker W7)", () => {
  const CLE = "sk-ant-api03-" + "z".repeat(95);
  test("un brief qui contient une clé reste en local, le reste part ; erreur claire ; le service refuse aussi un PUT direct", async () => {
    const { client, f, session } = await preparer();
    const s = await projetExemple("film-cle");
    await s.ecrire("film-cle", "projet.json", JSON.stringify({ brief: `Mon atelier. Clé : ${CLE}` }));
    const envoyes: string[] = [];
    const espion: ClientSauvegarde = { ...client, envoyer: async (p, c, d, e) => { envoyes.push(c); return client.envoyer(p, c, d, e); } };
    const err = await sauvegarder(s, "film-cle", espion).then(() => null, (e) => e as Error & { bilan: { refuses: string[] } });
    expect(err?.message).toContain("« film-cle/projet.json » contient une clé API Anthropic");
    expect(err?.bilan.refuses).toEqual(["projet.json"]);
    expect(envoyes.sort()).toEqual(["film.mp4", "storyboard.json", "voix/01.wav"]);
    expect(Object.keys(await client.manifeste("film-cle"))).not.toContain("projet.json");
    // Le client HTTP lui-même refuse (garde en profondeur) : rien ne part.
    await expect(client.envoyer("film-cle", "projet.json", new Blob([CLE]), "0".repeat(64))).rejects.toThrow(/clé API Anthropic/);
    // PUT direct au service (client qui contournerait la garde) : refusé, clé en majuscules et coupée d'un espace nul comprise.
    for (const texte of [JSON.stringify({ brief: CLE }), `{"brief":"${CLE.toUpperCase().slice(0, 30)}\u200b${CLE.toUpperCase().slice(30)}"}`]) {
      const corps = new TextEncoder().encode(texte);
      const r = await f("http://service/v1/projets/film-cle/fichiers/projet.json", { method: "PUT", body: corps, headers: { authorization: `Bearer ${session}`, "x-empreinte": await empreinte(new Blob([corps])) } });
      expect(r.status).toBe(400);
      expect((await r.json()).erreur.code).toBe("cle-anthropic");
    }
    expect(Object.keys(await client.manifeste("film-cle"))).not.toContain("projet.json");
  });
});

describe("sauvegarde : synchronisation", () => {
  test("seuls les fichiers changés partent ; journal exclu ; fichier supprimé retiré", async () => {
    const { client } = await preparer();
    const s = await projetExemple();
    const cache: CacheEmpreintes = new Map();
    const b1 = await sauvegarder(s, "film-a", client, cache);
    expect(b1.envoyes.sort()).toEqual(["film.mp4", "storyboard.json", "voix/01.wav"]);
    expect(b1.octets).toBe(13 + 2000 + 5000);
    const b2 = await sauvegarder(s, "film-a", client, cache);
    expect(b2).toEqual({ envoyes: [], retires: [], inchanges: 3, octets: 0, refuses: [] });
    await s.ecrire("film-a", "storyboard.json", '{"scenes":[1]}');
    await s.supprimer("film-a", "voix/01.wav");
    const b3 = await sauvegarder(s, "film-a", client, cache);
    expect(b3.envoyes).toEqual(["storyboard.json"]);
    expect(b3.retires).toEqual(["voix/01.wav"]);
    const m = await client.manifeste("film-a");
    expect(Object.keys(m).sort()).toEqual(["film.mp4", "storyboard.json"]);
    expect(m["storyboard.json"].empreinte).toBe(await empreinte(new Blob(['{"scenes":[1]}'])));
  });

  test("données locales effacées (Safari, autre appareil) : le projet revient sans perte", async () => {
    const { client } = await preparer();
    const s = await projetExemple();
    await sauvegarder(s, "film-a", client);
    const avant = await Promise.all((await s.lister("film-a")).filter((f) => f.chemin !== "travail.log").map(async (f) => [f.chemin, await empreinte((await s.lire("film-a", f.chemin))!)]));
    const neuf = stockageMemoire();
    expect(await restaurerAbsents(neuf, client)).toEqual(["film-a"]);
    const apres = await Promise.all((await neuf.lister("film-a")).map(async (f) => [f.chemin, await empreinte((await neuf.lire("film-a", f.chemin))!)]));
    expect(apres).toEqual(avant);
    // Rien à rapatrier la seconde fois ; un fichier local abîmé est remplacé.
    expect((await restaurer(neuf, "film-a", client)).recuperes).toEqual([]);
    await neuf.ecrire("film-a", "film.mp4", new Uint8Array(5000).fill(9));
    expect((await restaurer(neuf, "film-a", client)).recuperes).toEqual(["film.mp4"]);
  });

  test("restauration : sauvegarde abîmée détectée", async () => {
    const faux: ClientSauvegarde = {
      projets: async () => ["film-a"], manifeste: async () => ({ "a.txt": { empreinte: "0".repeat(64), taille: 1 } }),
      envoyer: async () => {}, recuperer: async () => new Blob(["x"]), retirer: async () => {}, supprimerProjet: async () => {},
    };
    await expect(restaurer(stockageMemoire(), "film-a", faux)).rejects.toThrow(/abîmée/);
  });
});

describe("sauvegarde : routes du service (R2 simulé)", () => {
  test("sans session : 401 ; comptes séparés", async () => {
    const a = await preparer();
    const b = await preparer();
    expect((await a.f("http://service/v1/projets")).status).toBe(401);
    await sauvegarder(await projetExemple(), "film-a", a.client);
    expect(await a.client.projets()).toEqual(["film-a"]);
    expect(await b.client.projets()).toEqual([]);
    expect(await b.client.manifeste("film-a")).toEqual({});
    await expect(b.client.recuperer("film-a", "storyboard.json")).rejects.toThrow(/absent/);
  });

  test("CORS : origine du studio web permise seulement", async () => {
    const { f, env, session } = await preparer();
    env.STUDIO_ORIGINES = "http://localhost:5190";
    const pre = await f("http://service/v1/projets/film-a/fichiers/a.txt", { method: "OPTIONS", headers: { origin: "http://localhost:5190" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-headers")).toContain("x-empreinte");
    expect((await f("http://service/v1/projets", { method: "OPTIONS", headers: { origin: "https://ailleurs.fr" } })).status).toBe(403);
    const r = await f("http://service/v1/projets", { headers: { origin: "http://localhost:5190", authorization: `Bearer ${session}` } });
    expect(r.headers.get("access-control-allow-origin")).toBe("http://localhost:5190");
    expect((await f("http://service/v1/projets", { headers: { origin: "https://ailleurs.fr", authorization: `Bearer ${session}` } })).headers.get("access-control-allow-origin")).toBeNull();
  });

  test("empreinte vérifiée, chemins refusés, taille plafonnée", async () => {
    const { f, session, client } = await preparer({ place: "0.004" });
    const h = { authorization: `Bearer ${session}` };
    const r1 = await f("http://service/v1/projets/film-a/fichiers/a.txt", { method: "PUT", body: "abc", headers: { ...h, "x-empreinte": "0".repeat(64) } });
    expect(r1.status).toBe(400);
    expect((await f("http://service/v1/projets/film-a/fichiers/a.txt", { method: "PUT", body: "abc", headers: h })).status).toBe(400);
    expect((await f("http://service/v1/projets/film-a/fichiers/..%2F..%2Fautre/x", { method: "PUT", body: "abc", headers: { ...h, "x-empreinte": await empreinte(new Blob(["abc"])) } })).status).toBe(400);
    expect((await f("http://service/v1/projets/Film/manifeste", { headers: h })).status).toBe(400);
    // Place du compte : 0,004 Mo (environ 4 Ko) ; un fichier de 5 000 octets est refusé.
    await expect(client.envoyer("film-a", "gros.bin", new Blob([new Uint8Array(5000)]), await empreinte(new Blob([new Uint8Array(5000)])))).rejects.toThrow(/place/);
    await client.envoyer("film-a", "petit.bin", new Blob([new Uint8Array(100)]), await empreinte(new Blob([new Uint8Array(100)])));
    expect(Object.keys(await client.manifeste("film-a"))).toEqual(["petit.bin"]);
  });

  test("projet supprimé : masqué tout de suite, purgé après 30 jours ; recréé, l'ancienne sauvegarde part", async () => {
    const { env, client } = await preparer();
    await sauvegarder(await projetExemple(), "film-a", client);
    await sauvegarder(await projetExemple("film-b"), "film-b", client);
    expect(await client.projets()).toEqual(["film-a", "film-b"]);
    await client.supprimerProjet("film-a");
    expect(await client.projets()).toEqual(["film-b"]);
    expect(await client.manifeste("film-a")).toEqual({});
    // Avant 30 jours : rien n'est purgé ; après : les fichiers de film-a seulement.
    expect(await purgerProjets(env, new Date(Date.now() + 29 * 86_400_000))).toBe(0);
    expect(await purgerProjets(env, new Date(Date.now() + 31 * 86_400_000))).toBeGreaterThanOrEqual(3);
    expect(Object.keys(await client.manifeste("film-b")).length).toBe(3);
    // Recréé avant la purge : l'ancien contenu disparaît, seul le nouveau reste.
    await client.supprimerProjet("film-b");
    const s = stockageMemoire();
    await s.ecrire("film-b", "storyboard.json", "{}");
    await sauvegarder(s, "film-b", client);
    expect(Object.keys(await client.manifeste("film-b"))).toEqual(["storyboard.json"]);
    expect(await client.projets()).toEqual(["film-b"]);
  });

  test("place du compte tenue en D1 : PUT concurrents sans dépassement, retraits et purge rendent la place", async () => {
    const { env, client } = await preparer({ place: "0.01" }); // 10 485 octets
    const db = env.DB as unknown as { sqlite: { query: (q: string) => { get: (...a: unknown[]) => unknown } } };
    const place = () => (db.sqlite.query("SELECT octets FROM place_sauvegarde").get() as { octets: number } | null)?.octets ?? 0;
    const blob = (n: number, k: number) => new Blob([new Uint8Array(n).fill(k)]);
    // 8 envois simultanés de 2 000 octets : 5 au plus tiennent sous 10 485.
    const r = await Promise.allSettled(Array.from({ length: 8 }, async (_, k) => client.envoyer("film-a", `f${k}.bin`, blob(2000, k), await empreinte(blob(2000, k)))));
    const passes = r.filter((x) => x.status === "fulfilled").length;
    expect(passes).toBe(5);
    expect(r.filter((x) => x.status === "rejected").every((x) => /place/.test(String((x as PromiseRejectedResult).reason)))).toBe(true);
    const m = await client.manifeste("film-a");
    expect(Object.keys(m).length).toBe(5);
    expect(place()).toBe(10_000);
    // Remplacer un fichier compte la différence ; le retirer rend sa place.
    const k0 = Object.keys(m)[0];
    await client.envoyer("film-a", k0, blob(500, 9), await empreinte(blob(500, 9)));
    expect(place()).toBe(8_500);
    await client.retirer("film-a", k0);
    expect(place()).toBe(8_000);
    // Projet supprimé puis purgé : place rendue.
    await client.supprimerProjet("film-a");
    await purgerProjets(env, new Date(Date.now() + 31 * 86_400_000));
    expect(place()).toBe(0);
  });

  test("place exacte : envois simultanés du même fichier comptés une fois", async () => {
    const { env, client } = await preparer();
    const db = env.DB as unknown as { sqlite: { query: (q: string) => { get: (...a: unknown[]) => unknown } } };
    const place = () => (db.sqlite.query("SELECT octets FROM place_sauvegarde").get() as { octets: number } | null)?.octets ?? 0;
    const b = new Blob([new Uint8Array(2000).fill(4)]);
    const e = await empreinte(b);
    await Promise.all(Array.from({ length: 6 }, () => client.envoyer("film-a", "meme.bin", b, e)));
    expect(place()).toBe(2000);
    const c = new Blob([new Uint8Array(700).fill(5)]);
    await Promise.all([client.envoyer("film-a", "meme.bin", c, await empreinte(c)), client.retirer("film-a", "autre.bin")]);
    expect(place()).toBe(700);
    await Promise.all([client.retirer("film-a", "meme.bin"), client.retirer("film-a", "meme.bin")]);
    expect(place()).toBe(0);
  });
});
