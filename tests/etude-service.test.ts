// Lot W5 : étude d'un site par le service (route POST /v1/etude), avec un faux Browser Run : le Chromium de Playwright,
// qui a l'interface du navigateur de @cloudflare/playwright. Fichiers en R2 (mémoire), crédits au grand livre, sites qui
// bloquent. L'étude du service doit égaler l'étude locale sur le site de test.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { dimensions, ecartsEtudes, ssim } from "./aides/comparer-etudes";
import { creerService } from "../service/src/index";
import { crediter, ouvrirCompte, sommeMouvements } from "../service/src/grand-livre";
import { lireBorne, navigateurGarde, purgerEtudes, type NavigateurService } from "../service/src/etude";
import { reserver } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { etudier, type Etude } from "../src/etude/etudier";

const SITE = resolve(import.meta.dir, "fixtures/site");
// Site de test servi en HTTP (Browser Run ne lit pas file:), plus deux pages qui bloquent.
const serveurSite = Bun.serve({
  hostname: "127.0.0.1", port: 0, fetch(req) {
    const p = new URL(req.url).pathname;
    if (p === "/bloque") return new Response("<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing.<script src=\"/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page\"></script></body></html>", { status: 403, headers: { "content-type": "text/html" } });
    if (p === "/redirige") return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
    if (p === "/absente") return new Response("<html><body>Not found</body></html>", { status: 404, headers: { "content-type": "text/html" } });
    const f = Bun.file(join(SITE, p === "/" ? "index.html" : p.slice(1)));
    return f.size ? new Response(f) : new Response("introuvable", { status: 404 });
  },
});
const ORIGINE = `http://127.0.0.1:${serveurSite.port}`;

let ouverts = 0;
const navigateurs: NavigateurService[] = [];
const ouvrirNavigateur = async () => { ouverts++; const b = await chromium.launch(); navigateurs.push(b as unknown as NavigateurService); return b as unknown as NavigateurService; };

async function preparer(o: { env?: Partial<Env>; credits?: number } = {}) {
  const db = d1Simule();
  const etudes = r2Memoire();
  const env: Env = { DB: db, ENV: "local", CREDITS_OFFERTS: "0", ETUDES: etudes as unknown as R2Bucket, ...o.env };
  const service = creerService(undefined, { ouvrirNavigateur });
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
  if (o.credits) await crediter(db, "client@exemple.fr", o.credits, "depart");
  const compte = await ouvrirCompte(db, "client@exemple.fr");
  const lire = (chemin: string, ses = s) => appeler(chemin, { headers: { authorization: `Bearer ${ses}` } });
  return { db, env, etudes, post, lire, session: s, autreSession: session, compte };
}

type Reponse = { id: string; etude: Etude; fichiers: { chemin: string; taille: number }[]; secondes: number; credits: { debites: number; solde: number }; rejoue?: boolean };

let local: Etude;
let dossierLocal: string;
let ctx: Awaited<ReturnType<typeof preparer>>;
let r: Reponse;
let dossierService: string;

beforeAll(async () => {
  dossierLocal = mkdtempSync(join(tmpdir(), "etude-locale-"));
  local = await etudier(`${ORIGINE}/`, dossierLocal);
  ctx = await preparer({ credits: 5 });
  const rep = await ctx.post("/v1/etude", { url: `${ORIGINE}/`, idempotence: "etude-0001" }, ctx.session);
  expect(rep.status).toBe(200);
  r = await rep.json() as Reponse;
  // Copie des fichiers comme le studio web : un GET par fichier.
  dossierService = mkdtempSync(join(tmpdir(), "etude-service-"));
  for (const f of r.fichiers) {
    const g = await ctx.lire(`/v1/etude/${r.id}/${f.chemin}`);
    expect(g.status).toBe(200);
    mkdirSync(join(dossierService, f.chemin, ".."), { recursive: true });
    writeFileSync(join(dossierService, f.chemin), new Uint8Array(await g.arrayBuffer()));
  }
}, 120_000);

afterAll(async () => {
  for (const b of navigateurs) await b.close().catch(() => {});
  serveurSite.stop(true);
  for (const d of [dossierLocal, dossierService]) if (d?.includes("etude-")) rmSync(d, { recursive: true, force: true });
});

describe("étude par le service (faux Browser Run)", () => {
  test("même étude que l'étude locale : textes, palette, charte, police, logo, sections, citations", () => {
    expect(ecartsEtudes(local, r.etude)).toEqual([]);
    expect(r.etude.palette).toEqual({ fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" });
    expect(r.etude.police).toEqual({ famille: "Fausse Police", fichiers: [{ poids: "300 900", chemin: "polices/fausse-police-0.woff2" }] });
    expect(r.etude.logo).toBe("logo.png");
    expect(r.etude.sections.length).toBe(3);
  });

  test("fichiers copiés : captures et sections aux mêmes dimensions et à l'image près, police et logo identiques", () => {
    expect(r.fichiers.map((f) => f.chemin).sort()).toEqual(["captures/desktop.png", "captures/mobile.png", "captures/section-1.png", "captures/section-2.png", "captures/section-3.png", "logo.png", "polices/fausse-police-0.woff2"]);
    for (const c of ["captures/desktop.png", "captures/mobile.png", ...r.etude.sections.map((s) => s.image)]) {
      expect(dimensions(join(dossierService, c))).toEqual(dimensions(join(dossierLocal, c)));
      expect(ssim(join(dossierService, c), join(dossierLocal, c))).toBeGreaterThan(0.99);
    }
    expect(dimensions(join(dossierService, "captures/desktop.png"))[0]).toBe(1440);
    expect(dimensions(join(dossierService, "captures/mobile.png"))[0]).toBe(780);
    for (const c of ["logo.png", "polices/fausse-police-0.woff2"]) expect(readFileSync(join(dossierService, c)).equals(readFileSync(join(dossierLocal, c)))).toBe(true);
  });

  test("débitée en crédits : 1 crédit, coût du navigateur noté, grand livre juste", async () => {
    expect(r.credits).toEqual({ debites: 1, solde: 4 });
    const a = ctx.db.sqlite.query("SELECT route, etat, credits, modele, cout_usd FROM appels WHERE cle = 'etude-0001'").get() as { route: string; etat: string; credits: number; modele: string; cout_usd: number };
    expect(a).toMatchObject({ route: "etude", etat: "fait", credits: 1, modele: "browser-run" });
    expect(a.cout_usd).toBeGreaterThan(0);
    expect(a.cout_usd).toBeLessThan(0.01);
    expect(r.secondes).toBeGreaterThan(0);
    expect(await sommeMouvements(ctx.db, ctx.compte.id)).toBe(4);
  });

  test("rejouée sous la même clé : même réponse, pas de second débit ni de navigateur", async () => {
    const avant = ouverts;
    const b = await (await ctx.post("/v1/etude", { url: `${ORIGINE}/`, idempotence: "etude-0001" }, ctx.session)).json() as Reponse;
    expect(b.rejoue).toBe(true);
    expect(b.etude).toEqual(r.etude);
    expect(b.credits.solde).toBe(4);
    expect(ouverts).toBe(avant);
  });

  test("fichiers lisibles par leur compte seulement, chemins contrôlés", async () => {
    const autre = await ctx.autreSession("autre@exemple.fr");
    expect((await ctx.lire(`/v1/etude/${r.id}/logo.png`, autre)).status).toBe(404);
    expect((await ctx.lire(`/v1/etude/${r.id}/..%2F..%2Fetude.json`)).status).toBe(400);
    expect((await ctx.lire(`/v1/etude/${r.id}/captures/autre.png`)).status).toBe(400);
    expect((await ctx.lire(`/v1/etude/${r.id}/logo.png`, "")).status).toBe(401);
  });

  test("purge : les fichiers de plus de 24 h sont supprimés", async () => {
    const n = ctx.etudes.objets.size;
    expect(await purgerEtudes(ctx.env, new Date(Date.now() + 23 * 3600_000))).toBe(0);
    expect(await purgerEtudes(ctx.env, new Date(Date.now() + 25 * 3600_000))).toBe(n);
    expect(ctx.etudes.objets.size).toBe(0);
  });
});

describe("sites qui empêchent l'étude", () => {
  test("protection anti-robot : message clair, crédit rendu", async () => {
    const c = await preparer({ credits: 2 });
    const rep = await c.post("/v1/etude", { url: `${ORIGINE}/bloque`, idempotence: "etude-bloque" }, c.session);
    expect(rep.status).toBe(422);
    const j = (await rep.json() as { erreur: { code: string; message: string } }).erreur;
    expect(j.code).toBe("bloque");
    expect(j.message).toContain("bloque les robots");
    expect(j.message).toContain("Aucun crédit débité (solde : 2)");
    expect(await sommeMouvements(c.db, c.compte.id)).toBe(2);
  }, 60_000);

  test("page absente (404 sans contenu) et nom de domaine inconnu", async () => {
    const c = await preparer({ credits: 2 });
    const a = (await (await c.post("/v1/etude", { url: `${ORIGINE}/absente`, idempotence: "etude-absente" }, c.session)).json() as { erreur: { code: string; message: string } }).erreur;
    expect(a.code).toBe("http");
    expect(a.message).toContain("erreur 404");
    const d = (await (await c.post("/v1/etude", { url: "https://site-qui-n-existe-pas.invalid/", idempotence: "etude-dns-01" }, c.session)).json() as { erreur: { code: string; message: string } }).erreur;
    expect(d.code).toBe("introuvable");
    expect(d.message).toContain("introuvable");
    expect((await ouvrirCompte(c.db, "client@exemple.fr")).solde).toBe(2);
  }, 60_000);

  test("adresse locale refusée hors service local, crédits insuffisants : sans navigateur ni débit", async () => {
    const avant = ouverts;
    const c = await preparer({ credits: 2 });
    delete c.env.ENV; // service déployé (la connexion par mail ci-dessus demandait le mode local)
    const a = await c.post("/v1/etude", { url: `${ORIGINE}/`, idempotence: "etude-local1" }, c.session);
    expect(a.status).toBe(400);
    expect(((await a.json()) as { erreur: { code: string } }).erreur.code).toBe("adresse");
    const pauvre = await preparer();
    const b = await pauvre.post("/v1/etude", { url: `${ORIGINE}/`, idempotence: "etude-pauvre" }, pauvre.session);
    expect(b.status).toBe(402);
    expect(ouverts).toBe(avant);
  });

  test("sans stockage branché : 503 clair", async () => {
    const c = await preparer({ credits: 2, env: { ETUDES: undefined } });
    const a = await c.post("/v1/etude", { url: `${ORIGINE}/`, idempotence: "etude-sans-r2" }, c.session);
    expect(a.status).toBe(503);
  });
});

describe("garde des adresses au-delà de l'adresse donnée (retour du checker)", () => {
  test("redirection vers une adresse interne : étude arrêtée, message clair, crédit rendu", async () => {
    const c = await preparer({ credits: 2 });
    const rep = await c.post("/v1/etude", { url: `${ORIGINE}/redirige`, idempotence: "etude-redirige" }, c.session);
    const j = (await rep.json() as { erreur: { code: string; message: string } }).erreur;
    expect([rep.status, j.code]).toEqual([400, "adresse"]);
    expect(j.message).toContain("renvoie vers une adresse refusée (169.254.169.254)");
    expect(j.message).toContain("Aucun crédit débité (solde : 2)");
  }, 60_000);

  test("navigateur gardé : navigation et sous-ressources hors garde abandonnées, rien n'arrive à la cible", async () => {
    let recues = 0;
    const cible = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => { recues++; return new Response("x"); } });
    const b = await chromium.launch();
    try {
      const g = navigateurGarde(b as unknown as NavigateurService, false);
      const page = await g.navigateur.newPage({ viewport: { width: 400, height: 300 }, userAgent: "essai", locale: "fr-FR" });
      await page.setContent(`<img src="http://127.0.0.1:${cible.port}/espion.png"><iframe src="http://127.0.0.1:${cible.port}/cadre"></iframe><script>fetch("http://127.0.0.1:${cible.port}/xhr").catch(() => {})</script>`);
      await page.waitForTimeout(500);
      const nav = await page.goto(`http://127.0.0.1:${cible.port}/`).then(() => "ok", (e) => String(e));
      expect(nav).toContain("ERR_BLOCKED_BY_CLIENT");
      expect(g.refus()).toBe(`http://127.0.0.1:${cible.port}/`);
      expect(recues).toBe(0);
    } finally { await b.close(); cible.stop(true); }
  }, 60_000);

  test("fetch des fichiers du site : redirections suivies à la main, chaque saut gardé", async () => {
    const sauts: Record<string, Response> = {};
    const faux = (async (u: string, i: RequestInit) => { expect(i.redirect).toBe("manual"); return sauts[u]?.clone() ?? new Response("ok"); }) as unknown as typeof fetch;
    sauts["https://site.fr/logo.png"] = new Response(null, { status: 302, headers: { location: "http://10.0.0.1/logo.png" } });
    await expect(lireBorne("https://site.fr/logo.png", false, faux)).rejects.toThrow("Adresse refusée");
    sauts["https://site.fr/a.png"] = new Response(null, { status: 301, headers: { location: "/b.png" } });
    expect(new TextDecoder().decode(await lireBorne("https://site.fr/a.png", false, faux))).toBe("ok");
    for (let i = 0; i < 8; i++) sauts[`https://site.fr/boucle${i}`] = new Response(null, { status: 302, headers: { location: `/boucle${i + 1}` } });
    await expect(lireBorne("https://site.fr/boucle0", false, faux)).rejects.toThrow("trop de redirections");
  });

  test("limite par heure commune à l'étude et à la visite ; chemin mal encodé : 400", async () => {
    const c = await preparer({ credits: 30 });
    for (let i = 0; i < 20; i++) expect((await reserver(c.db, c.compte.id, `cle-limite-${i}`, i % 2 ? "visite" : "etude", 0, { limiteHeure: 20, routesLimite: ["etude", "visite"] })).etat).toBe("reserve");
    expect((await reserver(c.db, c.compte.id, "cle-limite-x", "visite", 0, { limiteHeure: 20, routesLimite: ["etude", "visite"] })).etat).toBe("limite-heure");
    const v = await c.post("/v1/etude/visite", { url: `${ORIGINE}/`, idempotence: "visite-limite" }, c.session);
    expect(v.status).toBe(429);
    expect(((await v.json()) as { erreur: { message: string } }).erreur.message).toContain("Trop d'études et de visites (20 par heure en tout)");
    expect((await c.lire("/v1/etude/etude-0001/%E0%A4%A.png")).status).toBe(400);
  });
});
