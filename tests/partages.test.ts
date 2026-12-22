// Partage par R2 (lot 1.5, décision 14) : envoi volontaire d'un film ou d'un dossier de travail, lien de partage
// (page de lecture servie par le Worker, lecture par plages), retrait, expiration (90 jours pour un rendu, 30 pour un
// dossier) et purge. R2 simulé par Miniflare (getPlatformProxy, rien d'envoyé), D1 simulé sur bun:sqlite.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { poserForfait } from "../service/src/forfaits";
import { purgerEnvois } from "../service/src/partages";
import type { Env } from "../service/src/config";
import { clientPartage } from "../src/partage/client";
import { filmCourt } from "./aides/film-court";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const RACINE = join(import.meta.dir, "..");
let proxy: { env: { PARTAGES: R2Bucket }; dispose: () => Promise<void> };
beforeAll(async () => {
  const { getPlatformProxy } = await import(join(RACINE, "service/node_modules/wrangler"));
  proxy = await getPlatformProxy({ configPath: join(RACINE, "service/wrangler.jsonc"), persist: false });
}, 60_000);
afterAll(async () => { await proxy?.dispose(); });

// Sous Bun, le corps en flux d'un objet lu par le mandataire de Miniflare casse (voir sauvegarde.test.ts) : l'objet
// est lu en entier, plage comprise.
function sansFlux(b: R2Bucket): R2Bucket {
  return new Proxy(b, {
    get(cible, nom) {
      if (nom !== "get") return Reflect.get(cible, nom).bind(cible);
      return async (cle: string, o?: R2GetOptions) => {
        const x = await cible.get(cle, o);
        if (!x || !("arrayBuffer" in x)) return x;
        const octets = await x.arrayBuffer();
        return { key: x.key, size: x.size, range: x.range, httpEtag: x.httpEtag, httpMetadata: x.httpMetadata, customMetadata: x.customMetadata,
          writeHttpMetadata: (h: Headers) => x.writeHttpMetadata(h), body: new Blob([octets]).stream(), arrayBuffer: async () => octets };
      };
    },
  });
}

// Un MP4 minimal pour le contrôle de type : boîte ftyp puis des octets.
const mp4 = (n = 5000) => { const o = new Uint8Array(n).map((_, i) => i % 251); o.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], 0); return o; };
const zip = (n = 3000) => { const o = new Uint8Array(n).fill(9); o.set([0x50, 0x4b, 0x03, 0x04], 0); return o; };

async function preparer() {
  const db = d1Simule();
  const env: Env = { DB: db, ENV: "local", PARTAGES: sansFlux(proxy.env.PARTAGES), URL_PARTAGE: "https://voir.exemple" };
  const service = creerService();
  const f = ((u: string, i?: RequestInit) => service.fetch(new Request(u, i), env)) as unknown as typeof fetch;
  const connecter = async () => {
    const email = `p${crypto.randomUUID().slice(0, 8)}@exemple.fr`;
    await f("http://service/v1/connexion", { method: "POST", body: JSON.stringify({ email }) });
    const mail = db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string };
    const { session } = await (await f("http://service/v1/connexion/verifier", { method: "POST", body: JSON.stringify({ jeton: /jeton=([0-9a-f]{64})/.exec(mail.corps)![1] }) })).json() as { session: string };
    const id = (db.sqlite.query("SELECT id FROM comptes WHERE email = ?1").get(email) as { id: string }).id;
    return { session, id, client: clientPartage("http://service", session, f) };
  };
  return { db, env, f, connecter };
}

describe("partage d'un film", () => {
  test("envoi volontaire, lien de partage, page de lecture, lecture par plages ; 90 jours", async () => {
    const s = await preparer();
    const a = await s.connecter();
    await poserForfait(s.db, a.id, "solo", { source: "admin" });
    const film = mp4();
    const e = await a.client.envoyer(film, { type: "rendu", titre: "Atelier Ferrand <lancement>" });
    expect(e.url).toBe(`https://voir.exemple/p/${e.id}`);
    expect(e.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Date.parse(e.expire) - Date.now()).toBeGreaterThan(89.9 * 86_400_000);
    expect(Date.parse(e.expire) - Date.now()).toBeLessThanOrEqual(90 * 86_400_000);

    const page = await s.f(`http://service/p/${e.id}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(page.headers.get("x-robots-tag")).toBe("noindex");
    const html = await page.text();
    expect(html).toContain(`src="/p/${e.id}/film.mp4"`);
    expect(html).toContain("Atelier Ferrand &lt;lancement&gt;"); // titre échappé
    expect(html).not.toContain("MotionStudio"); // forfait payant : pas de mention

    const entier = await s.f(`http://service/p/${e.id}/film.mp4`);
    expect(entier.headers.get("content-type")).toBe("video/mp4");
    expect(entier.headers.get("accept-ranges")).toBe("bytes");
    expect(new Uint8Array(await entier.arrayBuffer())).toEqual(film);
    const plage = await s.f(`http://service/p/${e.id}/film.mp4`, { headers: { range: "bytes=100-199" } });
    expect(plage.status).toBe(206);
    expect(plage.headers.get("content-range")).toBe(`bytes 100-199/${film.length}`);
    expect(new Uint8Array(await plage.arrayBuffer())).toEqual(film.slice(100, 200));

    expect((await a.client.lister()).map((x) => x.id)).toEqual([e.id]);
  });

  test("refus : sans session, empreinte fausse, pas un MP4, trop gros", async () => {
    const s = await preparer();
    const a = await s.connecter();
    expect((await s.f("http://service/v1/partages?type=rendu", { method: "POST", body: mp4() })).status).toBe(401);
    const brut = (corps: Uint8Array, empreinte: string, type = "rendu") => s.f(`http://service/v1/partages?type=${type}`, { method: "POST", body: corps, headers: { authorization: `Bearer ${a.session}`, "x-empreinte": empreinte, "content-length": String(corps.byteLength) } });
    expect((await brut(mp4(), "0".repeat(64))).status).toBe(400);
    await expect(a.client.envoyer(zip(), { type: "rendu" })).rejects.toThrow(/MP4/);
    await expect(a.client.envoyer(mp4(), { type: "dossier" })).rejects.toThrow(/zip/);
    expect((await brut(mp4(), "x", "autre")).status).toBe(400);
    expect((await s.f("http://service/v1/partages?type=rendu", { method: "POST", body: "x", headers: { authorization: `Bearer ${a.session}`, "x-empreinte": "0".repeat(64), "content-length": String(200 * 1024 * 1024) } })).status).toBe(413);
  });

  test("compte gratuit : la page ajoute la mention du produit ; 3 partages actifs au plus", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await a.client.envoyer(mp4(), { type: "rendu", titre: `film ${i}` })).id);
    await expect(a.client.envoyer(mp4(), { type: "rendu" })).rejects.toThrow(/3 partages actifs/);
    const html = await (await s.f(`http://service/p/${ids[0]}`)).text();
    expect(html).toContain("MotionStudio");
    // Un partage retiré libère sa place.
    await a.client.retirer(ids[0]);
    expect((await a.client.envoyer(mp4(), { type: "rendu" })).id).toBeTruthy();
  });

  test("retrait : l'objet part de R2 tout de suite, le lien ne sert plus ; seul le propriétaire retire", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const b = await s.connecter();
    const e = await a.client.envoyer(mp4(), { type: "rendu" });
    await expect(b.client.retirer(e.id)).rejects.toThrow(/introuvable/);
    await a.client.retirer(e.id);
    expect((await s.f(`http://service/p/${e.id}`)).status).toBe(404);
    expect((await s.f(`http://service/p/${e.id}/film.mp4`)).status).toBe(404);
    expect(await s.env.PARTAGES!.head(`rendus/${e.id}/film.mp4`)).toBeNull();
    expect(await a.client.lister()).toEqual([]);
  });
});

describe("place et corps de requête bornés", () => {
  test("content-length exigé ; corps plus long ou plus court que l'annonce : refusé, place rendue", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const corps = mp4(4000);
    const h = { authorization: `Bearer ${a.session}`, "x-empreinte": "0".repeat(64) };
    const sansLongueur = new Request("http://service/v1/partages?type=rendu", { method: "POST", body: new Blob([corps]).stream(), headers: h, duplex: "half" } as RequestInit);
    sansLongueur.headers.delete("content-length");
    expect((await creerService().fetch(sansLongueur, s.env)).status).toBe(411);
    expect((await s.f("http://service/v1/partages?type=rendu", { method: "POST", body: corps, headers: { ...h, "content-length": "100" } })).status).toBe(400);
    expect((await s.f("http://service/v1/partages?type=rendu", { method: "POST", body: corps, headers: { ...h, "content-length": "9000" } })).status).toBe(400);
    expect(s.db.sqlite.query("SELECT COALESCE(SUM(octets), 0) AS o FROM place_partages").get()).toEqual({ o: 0 });
  });

  test("place totale par compte, dossiers compris : au-delà, 413 ; un retrait et la purge la rendent", async () => {
    const s = await preparer();
    s.env.PLACE_PARTAGES_KO = "10"; // 10 Ko pour l'essai (gratuit par défaut : 200 Mo)
    const a = await s.connecter();
    const d1 = await a.client.envoyer(zip(4000), { type: "dossier" });
    await a.client.envoyer(zip(4000), { type: "dossier" });
    await expect(a.client.envoyer(zip(4000), { type: "dossier" })).rejects.toThrow(/place des partages/);
    expect(s.db.sqlite.query("SELECT octets FROM place_partages").get()).toEqual({ octets: 8000 });
    await a.client.retirer(d1.id);
    expect(s.db.sqlite.query("SELECT octets FROM place_partages").get()).toEqual({ octets: 4000 });
    const d3 = await a.client.envoyer(zip(4000), { type: "dossier" });
    s.db.sqlite.query("UPDATE envois SET expire = ?1 WHERE id = ?2").run(new Date(Date.now() - 1000).toISOString(), d3.id);
    await purgerEnvois(s.env);
    expect(s.db.sqlite.query("SELECT octets FROM place_partages").get()).toEqual({ octets: 4000 });
  });

  test("deux retraits simultanés du même envoi, deux purges simultanées : la place n'est rendue qu'une fois", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const garde = await a.client.envoyer(zip(3000), { type: "dossier" });
    const e = await a.client.envoyer(zip(2000), { type: "dossier" });
    const r = await Promise.allSettled([a.client.retirer(e.id), a.client.retirer(e.id), a.client.retirer(e.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(s.db.sqlite.query("SELECT octets FROM place_partages").get()).toEqual({ octets: 3000 });
    s.db.sqlite.query("UPDATE envois SET expire = ?1 WHERE id = ?2").run(new Date(Date.now() - 1000).toISOString(), garde.id);
    const n = await Promise.all([purgerEnvois(s.env), purgerEnvois(s.env), purgerEnvois(s.env)]);
    expect(n.reduce((x, y) => x + y, 0)).toBe(1);
    expect(s.db.sqlite.query("SELECT octets FROM place_partages").get()).toEqual({ octets: 0 });
  });

  test("envois simultanés près du plafond : la place n'est jamais dépassée", async () => {
    const s = await preparer();
    s.env.PLACE_PARTAGES_KO = "10";
    const a = await s.connecter();
    const r = await Promise.allSettled(Array.from({ length: 6 }, () => a.client.envoyer(zip(3000), { type: "dossier" })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(3);
    expect((s.db.sqlite.query("SELECT octets FROM place_partages").get() as { octets: number }).octets).toBe(9000);
  });
});

describe("dossier de travail envoyé", () => {
  test("30 jours, jamais public, relu par son propriétaire seulement", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const b = await s.connecter();
    const d = zip();
    const e = await a.client.envoyer(d, { type: "dossier", titre: "atelier-ferrand" });
    expect(e.url).toBeNull();
    expect(Math.round((Date.parse(e.expire) - Date.now()) / 86_400_000)).toBe(30);
    expect((await s.f(`http://service/p/${e.id}`)).status).toBe(404);
    expect(new Uint8Array(await a.client.telecharger(e.id))).toEqual(d);
    await expect(b.client.telecharger(e.id)).rejects.toThrow(/introuvable/);
  });
});

describe("expiration et purge", () => {
  test("lien expiré : 410 ; la purge retire de R2 ce qui a expiré ou a été retiré, et rien d'autre", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const vieux = await a.client.envoyer(mp4(), { type: "rendu" });
    const dossier = await a.client.envoyer(zip(), { type: "dossier" });
    const actif = await a.client.envoyer(mp4(), { type: "rendu" });
    // 91 jours plus tard pour le rendu, 31 pour le dossier : les dates d'expiration passent.
    s.db.sqlite.query("UPDATE envois SET expire = ?1 WHERE id IN (?2, ?3)").run(new Date(Date.now() - 1000).toISOString(), vieux.id, dossier.id);
    const page = await s.f(`http://service/p/${vieux.id}`);
    expect(page.status).toBe(410);
    expect(await page.text()).toContain("expiré");
    expect((await s.f(`http://service/p/${vieux.id}/film.mp4`)).status).toBe(410);
    expect(await purgerEnvois(s.env)).toBe(2);
    expect(await s.env.PARTAGES!.head(`rendus/${vieux.id}/film.mp4`)).toBeNull();
    expect(await s.env.PARTAGES!.head(`dossiers/${dossier.id}/dossier.zip`)).toBeNull();
    expect(await s.env.PARTAGES!.head(`rendus/${actif.id}/film.mp4`)).not.toBeNull();
    expect(await purgerEnvois(s.env)).toBe(0); // déjà purgés
    expect((await a.client.lister()).map((x) => x.id)).toEqual([actif.id]);
    // La tâche planifiée du Worker purge aussi.
    s.db.sqlite.query("UPDATE envois SET expire = ?1 WHERE id = ?2").run(new Date(Date.now() - 1000).toISOString(), actif.id);
    await creerService().scheduled({} as ScheduledController, s.env);
    expect(await s.env.PARTAGES!.head(`rendus/${actif.id}/film.mp4`)).toBeNull();
  });
});

describe("ms partager", () => {
  test("le film rendu part au service et le lien le joue ; --dossier envoie le zip du projet", async () => {
    const s = await preparer();
    const a = await s.connecter();
    const serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (r) => creerService().fetch(r, s.env), maxRequestBodySize: 200 * 1024 * 1024 });
    try {
      // Nom de projet permis par le stockage (minuscules) : le zip du dossier porte ce nom.
      const d = filmCourt(join(mkdtempSync(join(tmpdir(), "ms-partage-")), "essai-cli"));
      const film = mp4(20_000);
      writeFileSync(join(d, "film.mp4"), film);
      const env = { ...process.env, MS_WORKER_URL: `http://127.0.0.1:${serveur.port}`, MS_WORKER_JETON: a.session };
      const lancer = async (...x: string[]) => { const p = Bun.spawn(["bun", join(RACINE, "scripts/ms.ts"), "partager", d, ...x], { env, stdout: "pipe", stderr: "pipe" }); await p.exited; return (await new Response(p.stdout).text()) + (await new Response(p.stderr).text()); };
      const sortie = await lancer("--titre", "Essai CLI");
      const lien = /lien de partage : (\S+)/.exec(sortie)?.[1];
      expect(lien).toMatch(/^https:\/\/voir\.exemple\/p\//);
      const id = lien!.split("/").at(-1)!;
      expect(new Uint8Array(await (await s.f(`http://service/p/${id}/film.mp4`)).arrayBuffer())).toEqual(film);
      expect(await (await s.f(`http://service/p/${id}`)).text()).toContain("Essai CLI");
      expect(await lancer("--dossier")).toContain("dossier envoyé");
      expect((await a.client.lister()).map((e) => e.type).sort()).toEqual(["dossier", "rendu"]);
    } finally { serveur.stop(true); }
  }, 60_000);
});
