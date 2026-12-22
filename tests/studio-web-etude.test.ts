// Lot W5, de bout en bout dans Chrome : studio web servi en fichiers statiques, film créé depuis l'adresse d'un site.
// Le service (dans ce processus, D1 simulé, R2 en mémoire) étudie le site par un faux Browser Run (le Chromium de
// Playwright, même interface que @cloudflare/playwright), la page copie l'étude dans OPFS puis écrit le storyboard par
// le Worker (faux Anthropic des réponses écrites d'avance). Puis la visite filmée (images du screencast assemblées en
// MP4 dans la page), un site qui bloque les robots, et le message sans connexion au service. Sans compte ni dépense.
import { fauxAnthropic, poserCleFausse } from "./aides/cle-fausse";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import type { NavigateurService } from "../service/src/etude";
import type { Env } from "../service/src/config";
import { messageFactice } from "../service/scripts/reponses-films";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const SITE = resolve(import.meta.dir, "fixtures/site");
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.serve>;
let site: ReturnType<typeof Bun.serve>;
let adresseService = "";
let adresseSite = "";
let navigateur: Browser;
const fauxBrowserRun: NavigateurService[] = [];
const db = d1Simule();
const etudes = r2Memoire();
let anthropic: ReturnType<typeof fauxAnthropic>;
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-etude-"));

const promptDe = (corps: { messages: { content: { type: string; text?: string }[] }[] }) => corps.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

beforeAll(async () => {
  process.env.MS_ESSAIS = "1";
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  anthropic = fauxAnthropic();
  site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const p = new URL(req.url).pathname;
    if (p === "/bloque/") return new Response("<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing.</body></html>", { status: 403, headers: { "content-type": "text/html" } });
    const f = Bun.file(join(SITE, p === "/" ? "index.html" : p.slice(1)));
    return f.size ? new Response(f) : new Response("introuvable", { status: 404 });
  } });
  adresseSite = `http://127.0.0.1:${site.port}/`;
  // Le service joint Anthropic (faux) pour le storyboard, et les fichiers du site (police, logo) par fetch.
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    if (!url.startsWith("http://127.0.0.1:8788")) return fetch(u as string, init);
    const corps = JSON.parse(String(init!.body));
    return Response.json(messageFactice(corps.model, promptDe(corps)));
  }) as unknown as typeof fetch;
  const env: Env = { DB: db, ENV: "local", ANTHROPIC_URL: "http://127.0.0.1:8788/v1/messages", STUDIO_ORIGINES: STUDIO, CREDITS_OFFERTS: "0", ETUDES: etudes as unknown as R2Bucket };
  const worker = creerService(f, { ouvrirNavigateur: async () => { const b = await chromium.launch(); fauxBrowserRun.push(b as unknown as NavigateurService); return b as unknown as NavigateurService; } });
  service = Bun.serve({ hostname: "127.0.0.1", port: 0, maxRequestBodySize: 50 * 1024 * 1024, idleTimeout: 120, fetch: (req) => worker.fetch(req, env) });
  adresseService = `http://127.0.0.1:${service.port}`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
}, 180_000);

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  delete process.env.MS_ESSAIS;
  vite?.kill();
  service?.stop(true);
  site?.stop(true);
  anthropic?.stop(true);
  for (const b of fauxBrowserRun) await borne(b.close(), 5_000);
  await borne(navigateur?.close(), 15_000);
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 40_000);

async function nouvellePage() {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" })).newPage();
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.goto(STUDIO);
  await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
  return { page, erreurs };
}

async function connecter(page: Page, email: string, credits: number) {
  await page.goto(`${STUDIO}/#/reglages/service`);
  await page.fill("input[type=url]", adresseService);
  await page.click("button:has-text('Enregistrer l’adresse')");
  await page.fill("input[type=email]", email);
  await page.click("button:has-text('Recevoir le lien de connexion')");
  await page.waitForSelector("text=un lien part");
  const corps = (db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps;
  const lien = /https?:\/\/\S*jeton=[0-9a-f]{64}/.exec(corps)?.[0] ?? `#jeton=${/jeton=([0-9a-f]{64})/.exec(corps)![1]}`;
  await crediter(db, email, credits, `depart-${email}`);
  await page.fill("input[placeholder='Lien de connexion reçu par mail']", lien);
  await page.click("button:has-text('Se connecter')");
  await page.waitForSelector("text=Connecté au service", { timeout: 15_000 });
  // Claude : la clé du visiteur (faux Anthropic local), jamais le service.
  await poserCleFausse(page, STUDIO, anthropic.port);
}

async function creerDepuisSite(page: Page, url: string) {
  await page.goto(`${STUDIO}/#/nouveau`);
  await page.click("button:has-text('Un site')");
  await page.fill("input[type=url]", url);
  await page.click("form.formulaire-nouveau button.principal.grand");
}

const detail = (page: Page, nom: string) => page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom);
const solde = (email: string) => (db.sqlite.query("SELECT solde FROM comptes WHERE email = ?1").get(email) as { solde: number }).solde;

describe("studio web : film depuis un site (étude par le service)", () => {
  test("adresse → étude par le faux Browser Run → fichiers dans OPFS → storyboard ; visite filmée en MP4", async () => {
    const { page, erreurs } = await nouvellePage();
    await connecter(page, "w5@exemple.fr", 20);
    await creerDepuisSite(page, adresseSite);
    await page.waitForURL((u) => /#\/[a-z0-9-]+$/.test(u.hash) && !u.hash.endsWith("/nouveau"), { timeout: 15_000 });
    const nom = page.url().split("#/")[1];
    expect(nom).toBe("127-0-0-1");
    await page.waitForSelector("text=Fini : étude.", { timeout: 150_000 }).catch(async (e) => {
      console.error("étude non finie :", await page.locator(".bandeau").allInnerTexts(), JSON.stringify(await detail(page, nom)).slice(0, 2000));
      throw e;
    });
    const d = await detail(page, nom);
    expect(d.etude).toMatchObject({ url: adresseSite, titre: "Atelier Test, menuiserie à Tours", palette: { fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" }, police: "Fausse Police", policeSource: "site", logo: "logo.png" });
    expect(d.etude.sections.map((s: { titre: string }) => s.titre)).toEqual(["Fabriqué dans notre atelier", "Un seul interlocuteur", "Ils nous ont fait confiance"]);
    expect(d.storyboard?.scenes?.length).toBeGreaterThan(0);
    expect(d.travail).toBeNull();
    // Fichiers dans OPFS (servis par le service worker) : captures, sections, police, logo.
    const tailles = await page.evaluate(async ([n, chemins]) => Promise.all((chemins as string[]).map(async (c) => { const r = await fetch(`/media/${n}/${c}`); return r.ok ? (await r.arrayBuffer()).byteLength : 0; })),
      [nom, ["captures/desktop.png", "captures/mobile.png", "captures/section-1.png", "logo.png", "polices/fausse-police-0.woff2"]] as const);
    for (const t of tailles) expect(t).toBeGreaterThan(100);
    // Une unité du service pour l'étude ; le storyboard est écrit avec la clé du visiteur, pas par le service.
    const routes = (db.sqlite.query("SELECT route FROM appels WHERE compte = (SELECT id FROM comptes WHERE email = 'w5@exemple.fr') ORDER BY date").all() as { route: string }[]).map((a) => a.route);
    expect(routes[0]).toBe("etude");
    expect(routes).not.toContain("storyboard");

    // Visite filmée : onglet Médias, « Filmer le site ».
    const avant = solde("w5@exemple.fr");
    await page.click("[role=tab]:has-text('Médias')");
    await page.selectOption(".champ.etroit select", "8");
    await page.click("button:has-text('Filmer le site')");
    await page.waitForSelector("text=Fini : visite du site.", { timeout: 150_000 }).catch(async (e) => {
      console.error("visite non finie :", await page.locator(".bandeau").allInnerTexts(), JSON.stringify((await detail(page, nom)).journal));
      throw e;
    });
    expect(solde("w5@exemple.fr")).toBe(avant - 1);
    const b64 = await page.evaluate(async (n) => {
      const o = new Uint8Array(await (await fetch(`/media/${n}/videos/visite.mp4`)).arrayBuffer());
      let t = ""; for (let i = 0; i < o.length; i += 0x8000) t += String.fromCharCode(...o.subarray(i, i + 0x8000));
      return btoa(t);
    }, nom);
    const mp4 = join(dossier, "visite.mp4");
    await Bun.write(mp4, Buffer.from(b64, "base64"));
    const sonde = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,avg_frame_rate:format=duration", "-of", "json", mp4]).stdout.toString());
    expect(sonde.streams[0]).toMatchObject({ codec_name: "h264", width: 1440, height: 900, avg_frame_rate: "30/1" });
    expect(Number(sonde.format.duration)).toBeGreaterThan(5);
    expect(Number(sonde.format.duration)).toBeLessThan(12);
    // Images clés serrées (0,5 s), comme la visite du Mac.
    const cles = Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-show_entries", "frame=pts_time", "-of", "csv=p=0", mp4]).stdout.toString().trim().split("\n").map(Number);
    for (let i = 1; i < cles.length; i++) expect(cles[i] - cles[i - 1]).toBeLessThan(0.55);
    // La page défile : la première et la dernière image diffèrent.
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-ss", "0.2", "-i", mp4, "-frames:v", "1", join(dossier, "debut.png")]);
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-sseof", "-0.3", "-i", mp4, "-frames:v", "1", join(dossier, "fin.png")]);
    const s = /All:([\d.]+)/.exec(Bun.spawnSync(["ffmpeg", "-i", join(dossier, "debut.png"), "-i", join(dossier, "fin.png"), "-lavfi", "ssim", "-f", "null", "-"]).stderr.toString());
    expect(Number(s?.[1] ?? 1)).toBeLessThan(0.97); // page de test presque unie : 0,92 mesuré, 1 si elle ne défile pas
    const clics = await page.evaluate(async (n) => (await fetch(`/media/${n}/videos/visite.clics.json`)).json(), nom);
    expect(clics).toMatchObject({ largeur: 1440, hauteur: 900 });
    expect(Array.isArray(clics.clics)).toBe(true); // page de test : aucun bouton dans la fenêtre aux pauses (même règle que la visite locale)
    expect((await detail(page, nom)).videos).toContain("videos/visite.mp4");
    expect(erreurs).toEqual([]);
  }, 400_000);

  test("site qui bloque les robots : message clair dans le studio, crédit rendu", async () => {
    const { page } = await nouvellePage();
    await connecter(page, "bloque@exemple.fr", 10);
    await creerDepuisSite(page, `${adresseSite}bloque/`);
    await page.waitForSelector("text=bloque les robots", { timeout: 60_000 });
    expect(await page.locator("text=bloque les robots").first().innerText()).toContain("Pars d'un brief");
    expect(solde("bloque@exemple.fr")).toBe(10);
  }, 120_000);

  // Studio web sans service : l'étude d'une adresse n'existe pas ici. Le formulaire part de « Un brief », « Un site » dit où
  // faire l'étude (app de bureau) et le bouton est désactivé ; avec un service, tout revient (départ « Un site », champ, bouton).
  test("sans service : départ sur « Un brief », « Un site » explique et désactive ; avec un service, l'étude revient", async () => {
    const { page } = await nouvellePage();
    await page.goto(`${STUDIO}/#/nouveau`);
    await page.waitForSelector("form.formulaire-nouveau");
    expect(await page.getAttribute("button:has-text('Un brief')", "aria-pressed")).toBe("true");
    await page.click("button:has-text('Un site')");
    const message = page.locator("[role=status].bandeau-sans-claude", { hasText: "L'étude d'une adresse de site se fait dans l'app de bureau" });
    await message.waitFor({ timeout: 10_000 });
    expect(await message.innerText()).toContain("Ici, pars d'un brief.");
    expect(await page.locator("form.formulaire-nouveau input[type=url]").count()).toBe(0);
    expect(await page.locator("form.formulaire-nouveau button.principal.grand").isDisabled()).toBe(true);
    expect(page.url()).toContain("#/nouveau");
    await page.click("button:has-text('Un brief')");
    expect(await page.locator("form.formulaire-nouveau button.principal.grand").isDisabled()).toBe(false);

    await connecter(page, "depart-site@exemple.fr", 5);
    await page.goto(`${STUDIO}/#/nouveau`);
    await page.waitForSelector("form.formulaire-nouveau");
    expect(await page.getAttribute("button:has-text('Un site')", "aria-pressed")).toBe("true");
    expect(await page.locator("form.formulaire-nouveau input[type=url]").count()).toBe(1);
    expect(await page.locator("form.formulaire-nouveau button.principal.grand").isDisabled()).toBe(false);
  }, 90_000);
});
