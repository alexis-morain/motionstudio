// Essai du lot W5 sur le vrai Worker : `wrangler dev` (workerd, @cloudflare/playwright, binding BROWSER sur le Chrome
// de la machine, D1 et R2 locaux), parcours complet par HTTP comme le studio web : connexion par le lien du mail,
// crédits, POST /v1/etude, copie des fichiers, comparaison avec l'étude locale (Playwright) du même site au même
// moment ; visite filmée ; sites qui bloquent. Rien n'est déployé, aucun compte Cloudflare n'est touché.
//   bun service/scripts/essai-browser-run.ts [--sites <url>,<url>] [--sortie <dossier>] [--sans-visite]
// Sans --sites : le site de test (tests/fixtures/site, servi ici). Rapport JSON dans <sortie>/rapport.json.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Etude } from "../../src/etude/etudier";
import { etudierAPart } from "../../src/etude/a-part";
import { lirePaquetImages } from "../../src/etude/visite-commune";
import { dimensions, ecartsEtudes, ssim } from "../../tests/aides/comparer-etudes";

const RACINE = resolve(import.meta.dir, "../..");
const SERVICE = join(RACINE, "service");
const args = process.argv.slice(2);
const option = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const sortie = resolve(option("sortie") ?? mkdtempSync(join(tmpdir(), "essai-browser-run-")));
mkdirSync(sortie, { recursive: true });
const base = mkdtempSync(join(tmpdir(), "essai-br-d1-"));
const EMAIL = "essai@exemple.fr";

// Site de test servi en HTTP, avec une page qui bloque les robots.
const SITE = join(RACINE, "tests/fixtures/site");
const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
  const p = new URL(req.url).pathname;
  if (p === "/redirige") return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
  if (p === "/bloque") return new Response("<html><head><title>Just a moment...</title></head><body>Checking your browser.</body></html>", { status: 403, headers: { "content-type": "text/html" } });
  const f = Bun.file(join(SITE, p === "/" ? "index.html" : p.slice(1)));
  return f.size ? new Response(f) : new Response("introuvable", { status: 404 });
} });
const FIXTURE = `http://127.0.0.1:${site.port}/`;
const sites = args.includes("--sans-sites") ? [] : option("sites")?.split(",").filter(Boolean) ?? [FIXTURE];

const admin = (...a: string[]) => {
  const r = Bun.spawnSync(["bun", join(SERVICE, "scripts/admin.ts"), ...a, "--base", base], { cwd: SERVICE, stdout: "pipe", stderr: "pipe", env: process.env });
  if (r.exitCode !== 0) throw new Error(`admin ${a[0]} : ${r.stderr.toString()}`);
  return r.stdout.toString();
};

const port = 8800 + Math.floor(Math.random() * 150);
const ADRESSE = `http://127.0.0.1:${port}`;
let wrangler: ReturnType<typeof Bun.spawn> | null = null;
const rapport: Record<string, unknown> = { date: new Date().toISOString(), service: "wrangler dev (workerd, Chrome local)", sites: {} };

async function prets() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`${ADRESSE}/v1/compte`); if (r.status === 401) return; } catch { /* pas encore */ }
    await Bun.sleep(500);
  }
  throw new Error("wrangler dev ne répond pas");
}

try {
  admin("migrer");
  wrangler = Bun.spawn([join(SERVICE, "node_modules/.bin/wrangler"), "dev", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", base, "--show-interactive-dev-session=false"],
    { cwd: SERVICE, stdout: Bun.file(join(sortie, "wrangler.log")), stderr: Bun.file(join(sortie, "wrangler.err.log")), env: { ...process.env, CI: "1" } });
  await prets();
  const post = (c: string, corps: unknown, session?: string) => fetch(`${ADRESSE}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) } });
  await post("/v1/connexion", { email: EMAIL });
  const jeton = /jeton=([0-9a-f]{64})/.exec(admin("mail", EMAIL))![1];
  const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  admin("crediter", EMAIL, "20", "--cle", "essai-w5");
  const lire = (c: string) => fetch(`${ADRESSE}${c}`, { headers: { authorization: `Bearer ${session}` } });

  for (const [k, url] of sites.entries()) {
    const nom = new URL(url).hostname.replace(/[^a-z0-9]+/g, "-") + (url === FIXTURE ? "-fixture" : "");
    const dService = join(sortie, nom, "service");
    const dLocal = join(sortie, nom, "local");
    mkdirSync(dService, { recursive: true });
    console.log(`étude de ${url} par le Worker…`);
    const t0 = performance.now();
    const rep = await post("/v1/etude", { url, idempotence: `essai-${k}-${Date.now()}` }, session);
    const j = await rep.json() as { etude: Etude; fichiers: { chemin: string; taille: number }[]; secondes: number; id: string; credits: unknown; erreur?: unknown };
    const tService = (performance.now() - t0) / 1000;
    if (!rep.ok) { (rapport.sites as Record<string, unknown>)[url] = { statut: rep.status, erreur: j.erreur }; console.log(JSON.stringify(j.erreur)); continue; }
    for (const f of j.fichiers) {
      const g = await lire(`/v1/etude/${j.id}/${f.chemin}`);
      mkdirSync(join(dService, f.chemin, ".."), { recursive: true });
      writeFileSync(join(dService, f.chemin), new Uint8Array(await g.arrayBuffer()));
    }
    writeFileSync(join(dService, "etude.json"), JSON.stringify(j.etude, null, 2));
    console.log(`étude locale de ${url}…`);
    const t1 = performance.now();
    // Étude locale dans un processus à part : Playwright et un fetch de Bun dans le même processus se bloquent (piège connu).
    const local = await etudierAPart(url, dLocal);
    const tLocal = (performance.now() - t1) / 1000;
    const captures = ["captures/desktop.png", "captures/mobile.png"].map((c) => ({
      capture: c, service: dimensions(join(dService, c)), local: dimensions(join(dLocal, c)),
      ssim: dimensions(join(dService, c)).join() === dimensions(join(dLocal, c)).join() ? ssim(join(dService, c), join(dLocal, c)) : null,
    }));
    (rapport.sites as Record<string, unknown>)[url] = {
      secondesWorker: j.secondes, secondesAppel: Math.round(tService * 10) / 10, secondesLocal: Math.round(tLocal * 10) / 10, credits: j.credits,
      fichiers: j.fichiers.length, octets: j.fichiers.reduce((n, f) => n + f.taille, 0),
      ecarts: ecartsEtudes(local, j.etude), captures,
      service: { palette: j.etude.palette, police: j.etude.police?.famille, policeSource: j.etude.policeSource, logo: j.etude.logo, logoFond: j.etude.logoFond, sections: j.etude.sections.length, images: j.etude.images.length },
      local: { palette: local.palette, police: local.police?.famille, policeSource: local.policeSource, logo: local.logo, logoFond: local.logoFond, sections: local.sections.length, images: local.images.length },
    };
    console.log(JSON.stringify((rapport.sites as Record<string, unknown>)[url], null, 1).slice(0, 1500));
  }

  if (!args.includes("--sans-visite")) {
    console.log("visite filmée du site de test…");
    const rep = await post("/v1/etude/visite", { url: FIXTURE, secondes: 8, idempotence: `essai-visite-${Date.now()}` }, session);
    const j = await rep.json() as { id: string; images: number; duree: number; secondes: number; fichiers: { chemin: string; taille: number }[]; erreur?: unknown };
    if (rep.ok) {
      const paquet = new Uint8Array(await (await lire(`/v1/etude/${j.id}/videos/visite.images`)).arrayBuffer());
      const clics = await (await lire(`/v1/etude/${j.id}/videos/visite.clics.json`)).json();
      const p = lirePaquetImages(paquet);
      writeFileSync(join(sortie, "visite.images"), paquet);
      writeFileSync(join(sortie, "visite.clics.json"), JSON.stringify(clics, null, 2));
      // Première et dernière image gardées pour les voir.
      writeFileSync(join(sortie, "visite-premiere.jpg"), p.images[0].jpeg);
      writeFileSync(join(sortie, "visite-derniere.jpg"), p.images.at(-1)!.jpeg);
      const ecarts = p.images.slice(1).map((x, i) => x.t - p.images[i].t);
      rapport.visite = { images: p.images.length, duree: p.images.at(-1)!.t, dimensions: [p.largeur, p.hauteur], ecartMax: Math.max(...ecarts), octets: paquet.byteLength, clics, secondesWorker: j.secondes };
    } else rapport.visite = { statut: rep.status, erreur: j.erreur };
    console.log(JSON.stringify(rapport.visite).slice(0, 800));
  }

  const b = await post("/v1/etude", { url: `${FIXTURE}bloque`, idempotence: `essai-bloque-${Date.now()}` }, session);
  const d = await post("/v1/etude", { url: "https://site-qui-n-existe-pas-w5.invalid/", idempotence: `essai-dns-${Date.now()}` }, session);
  const t2 = performance.now();
  const red = await post("/v1/etude", { url: `${FIXTURE}redirige`, idempotence: `essai-redirige-${Date.now()}` }, session);
  rapport.bloques = { protection: { statut: b.status, ...(await b.json() as object) }, dns: { statut: d.status, ...(await d.json() as object) },
    redirection: { statut: red.status, secondes: Math.round((performance.now() - t2) / 100) / 10, ...(await red.json() as object) } };
  rapport.solde = await (await lire("/v1/compte")).json();
  console.log(JSON.stringify(rapport.bloques));
} catch (e) {
  rapport.erreur = String((e as Error).stack ?? e);
  console.error(e);
} finally {
  wrangler?.kill("SIGINT");
  await Promise.race([wrangler?.exited, Bun.sleep(8000)]);
  if (wrangler && wrangler.exitCode === null) wrangler.kill("SIGKILL");
  site.stop(true);
  writeFileSync(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
  if (base.includes("essai-br-d1-")) rmSync(base, { recursive: true, force: true });
  console.log(`rapport : ${join(sortie, "rapport.json")}`);
}
