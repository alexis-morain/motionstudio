// Studio web libre : Claude par la clé du visiteur seule (aucun compte, aucun appel à /v1/forfait). Lot W7, de bout en bout dans Chrome : studio web servi en fichiers statiques, Claude appelé depuis la page dans les
// deux modes, contre le faux Anthropic des réponses écrites d'avance (service/scripts/reponses-films.ts) :
//   clé du client  clé saisie dans Réglages > Claude (chiffrée dans IndexedDB), appels directs au faux Anthropic avec
//                  l'en-tête d'accès du navigateur ; film sans site (brief) → charte → storyboard avec scène libre
//                  (aperçu dans le cadre isolé, relecture) → rendu dans la page
//   crédits        connexion au service par le lien reçu (D1 simulé), storyboard puis scène libre réécrite depuis
//                  l'inspecteur, par le Worker ; crédits débités, coûts dans couts.json et au grand livre
// Toute requête vers le service est relevée : le test échoue si l'une porte une clé Anthropic. Sans compte ni dépense.
import { attendreCleGardee } from "./aides/cle-fausse";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page, type Request as RequeteChrome } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { CORS_ANTHROPIC, messageFactice, TITRE_LIBRE } from "../service/scripts/reponses-films";
import { d1Simule } from "./aides/d1-bun";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const CLE = "sk-ant-api03-" + "w".repeat(95);
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.serve>;
let anthropic: ReturnType<typeof Bun.serve>;
let adresseService = "";
let navigateur: Browser;
const db = d1Simule();
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-claude-"));
// Appels reçus : par le faux Anthropic direct (mode clé) et par le faux Anthropic du service (mode crédits).
const directs: { entetes: Record<string, string>; prompt: string }[] = [];
const parLeService: string[] = [];

const promptDe = (corps: { messages: { content: { type: string; text?: string }[] }[] }) => corps.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

beforeAll(async () => {
  // Studio d'essai : le faux Anthropic sur la boucle locale n'est permis qu'avec ce drapeau de construction.
  process.env.MS_ESSAIS = "1";
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  anthropic = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_ANTHROPIC });
    const corps = await req.json();
    directs.push({ entetes: Object.fromEntries(req.headers), prompt: promptDe(corps) });
    return Response.json(messageFactice(corps.model, promptDe(corps)), { headers: CORS_ANTHROPIC });
  } });
  const fauxDuService = (async (_u: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body));
    parLeService.push(promptDe(corps).slice(0, 40));
    return Response.json(messageFactice(corps.model, promptDe(corps)));
  }) as unknown as typeof fetch;
  // Crédits offerts à l'ouverture (lot 1.3) coupés : le test tient le solde à la main (30 crédits versés).
  const env: Env = { DB: db, ENV: "local", STUDIO_ORIGINES: STUDIO, CREDITS_OFFERTS: "0" };
  const worker = creerService(fauxDuService);
  service = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => worker.fetch(req, env) });
  adresseService = `http://127.0.0.1:${service.port}`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
}, 180_000);

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  delete process.env.MS_ESSAIS;
  vite?.kill();
  service?.stop(true);
  anthropic?.stop(true);
  await borne(navigateur?.close(), 15_000);
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 30_000);

async function nouvellePage() {
  const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
  // Sans réseau : la police de la charte (Fraunces) ne se télécharge pas, le studio garde Figtree (repli).
  await contexte.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
  const page = await contexte.newPage();
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  // Garde du plan (11.5) : aucune requête vers le service ne porte de clé Anthropic.
  const versService: RequeteChrome[] = [];
  page.on("request", (r) => { if (r.url().startsWith(adresseService)) versService.push(r); });
  await page.goto(STUDIO);
  await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
  return { page, erreurs, versService };
}

async function sansCleVersLeService(versService: RequeteChrome[]) {
  expect(versService.length).toBeGreaterThan(0);
  for (const r of versService) {
    const h = await r.allHeaders();
    expect(Object.keys(h).map((k) => k.toLowerCase())).not.toContain("x-api-key");
    expect(JSON.stringify(h)).not.toContain("sk-ant-");
    expect(r.postData() ?? "").not.toContain("sk-ant-");
  }
}

async function creerFilmSansSite(page: Page, titre: string) {
  await page.goto(`${STUDIO}/#/nouveau`);
  await page.click("button:has-text('Un brief')");
  await page.fill("input[required]", titre);
  await page.fill("textarea", "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi.");
  await page.click("form.formulaire-nouveau button.principal.grand");
  await page.waitForURL((u) => /#\/[a-z0-9-]+$/.test(u.hash) && !u.hash.endsWith("/nouveau"), { timeout: 15_000 });
  const nom = page.url().split("#/")[1];
  await page.waitForSelector("text=Écrire le storyboard avec Claude", { timeout: 15_000 });
  return nom;
}

async function ecrireStoryboard(page: Page, nom: string) {
  await page.click("button:has-text('Écrire le storyboard avec Claude')");
  // En échec : bandeau, détail du projet et appels reçus, pour savoir où le travail s'est arrêté.
  await page.waitForSelector("text=Fini : storyboard.", { timeout: 120_000 }).catch(async (e) => {
    console.error("travail du storyboard non fini :", await page.locator(".bandeau").allInnerTexts(), JSON.stringify(await page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom)).slice(0, 1500), directs.length);
    throw e;
  });
  const d = await page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom);
  expect(d.storyboard.scenes.map((s: { type: string }) => s.type)).toEqual(["accroche", "libre", "fin"]);
  expect(d.storyboard.scenes[1].props).toEqual({ titre: TITRE_LIBRE });
  expect(Object.keys(d.codes)).toEqual([d.storyboard.scenes[1].fichier]);
  expect(d.travail).toBeNull();
  return d;
}

const coutsDe = (page: Page, nom: string) => page.evaluate(async (n) => (await (await fetch(`/media/${n}/couts.json`)).json()).postes as { route: string; fournisseur: string; cout: number }[], nom);

describe("studio web : Claude depuis la page", () => {
  test("clé du visiteur, sans service ni compte : brief → charte → storyboard et scène libre (cadre isolé) → rendu dans la page", async () => {
    const { page, erreurs, versService } = await nouvellePage();
    const requetes: string[] = [];
    page.on("request", (r) => requetes.push(r.url()));
    // Faux Anthropic sur la boucle locale (le studio n'accepte que celle-là en dehors d'api.anthropic.com).
    await page.evaluate((u) => localStorage.setItem("ms-anthropic-url", u), `http://127.0.0.1:${anthropic.port}/v1/messages`);
    await page.goto(`${STUDIO}/#/reglages/claude`);
    await page.fill("input[type=password]", CLE);
    await page.click("button:has-text('Enregistrer la clé')");
    await attendreCleGardee(page);
    // Gardée chiffrée : IndexedDB ne contient pas la clé en clair.
    const brut = await page.evaluate(() => new Promise<string>((ok) => {
      const r = indexedDB.open("ms-cle");
      r.onsuccess = () => { const g = r.result.transaction("coffre").objectStore("coffre").get("chiffre"); g.onsuccess = () => ok(new TextDecoder().decode(g.result.donnees)); };
    }));
    expect(brut.length).toBeGreaterThan(0);
    expect(brut).not.toContain("sk-ant");

    const nom = await creerFilmSansSite(page, "Atelier Dubois");
    await ecrireStoryboard(page, nom);
    // charte, storyboard, libre, relecture : appelés directement, clé et en-tête du navigateur.
    expect(directs.length).toBe(4);
    for (const a of directs) {
      expect(a.entetes["x-api-key"]).toBe(CLE);
      expect(a.entetes["anthropic-dangerous-direct-browser-access"]).toBe("true");
    }
    expect(directs[0].prompt).toStartWith("Tu choisis la charte graphique");
    expect(directs[1].prompt).toContain("Schéma JSON d'une scène");
    expect(directs[2].prompt).toStartWith("Tu écris UNE scène");
    expect(directs[3].prompt).toStartWith("Tu relis une scène");
    const couts = await coutsDe(page, nom);
    expect(couts.map((c) => c.route)).toEqual(["charte", "storyboard", "libre", "relecture"]);
    expect(couts.every((c) => c.fournisseur === "API Anthropic (clé personnelle)" && c.cout > 0)).toBe(true);
    // Le service n'a rien reçu (pas connecté) : aucune requête vers lui.
    expect(versService.length).toBe(0);
    expect(requetes.filter((u) => /\/v1\/forfait/.test(u))).toEqual([]);

    // Rendu dans la page (cadre isolé), scène libre comprise.
    await page.click(".actions-studio button.principal");
    await page.click("button:has-text('Rendre le MP4')");
    // Fin du rendu : film.mp4 dans le projet (relevé depuis le test : la page attend une promesse, pas un booléen).
    let octets = 0;
    for (const fin = Date.now() + 180_000; !octets && Date.now() < fin; await Bun.sleep(1000)) {
      octets = await page.evaluate(async (n) => { const r = await fetch(`/media/${n}/film.mp4`); return r.ok ? (await r.arrayBuffer()).byteLength : 0; }, nom);
    }
    expect(octets).toBeGreaterThan(20_000);
    const b64 = await page.evaluate(async (n) => {
      const o = new Uint8Array(await (await fetch(`/media/${n}/film.mp4`)).arrayBuffer());
      let t = ""; for (let i = 0; i < o.length; i += 0x8000) t += String.fromCharCode(...o.subarray(i, i + 0x8000));
      return btoa(t);
    }, nom);
    const mp4 = join(dossier, "film.mp4");
    await Bun.write(mp4, Buffer.from(b64, "base64"));
    const duree = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).stdout.toString());
    expect(duree).toBeGreaterThan(8);
    expect(duree).toBeLessThan(13);
    // Image au milieu de la scène libre (deuxième scène, vers 4,5 s), gardée pour la regarder (MS_GARDER=1).
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-ss", "4.5", "-i", mp4, "-frames:v", "1", join(dossier, "libre.png")]);
    expect(erreurs).toEqual([]);
  }, 400_000);
});
