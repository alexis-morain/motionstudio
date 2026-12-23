// Lot 1.4 : parcours complet du studio en anglais, joué dans Chrome, sans texte français restant ; studio local (API du
// serveur) puis studio web (OPFS, service worker). Navigateur en en-US, aucun réglage : la langue du système choisit.
// Le contenu (film en anglais, titres, résumé de bibliothèque, noms de voix) est marqué translate="no", un journal du
// moteur resté en français lang="fr" : tout le reste visible est cherché, textes et attributs lus (title, aria-label,
// placeholder, alt, optgroup). Environ 1 min (constructions comprises).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { creerApi } from "../src/serveur/api";
import { construireUi } from "../scripts/serveur";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { filmAnglais } from "./aides/film-anglais";

const RACINE = join(import.meta.dir, "..");
const JETON = "jeton-du-parcours-anglais-01";
// Port libre tiré au lancement (comme tests/studio-web.test.ts) : un vite preview resté d'une série interrompue servirait l'ancien studio.
const PORT_WEB = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
let films: string;
let serveur: ReturnType<typeof Bun.serve>;
let vite: ReturnType<typeof servirStudioWeb>;
let navigateur: Browser;
let zip: Blob;

beforeAll(async () => {
  construireUi();
  construireStudioWeb({ siBesoin: true });
  films = mkdtempSync(join(tmpdir(), "ms-anglais-"));
  filmAnglais(join(films, "bright-desk"));
  zip = await exporterProjet(stockageDisque(films), "bright-desk");
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: creerApi({ racine: films, ui: join(RACINE, "ui/dist"), jeton: JETON, lancer: () => {} }) });
  vite = servirStudioWeb(PORT_WEB);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT_WEB}`)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  // Mêmes réglages que tests/studio-web.test.ts : isolation des sites, et sous forte charge Chrome ne remet pas pages et
  // cadres dans un même processus (--renderer-process-limit).
  navigateur = await chromium.launch({ channel: "chrome", ignoreDefaultArgs: ["--disable-site-isolation-trials"],
    args: ["--site-per-process", "--enable-features=IsolateSandboxedIframes", "--renderer-process-limit=64"] });
}, 240_000);

afterAll(async () => {
  // La fermeture de Chrome reste parfois en attente après le studio web (service worker en place, une fois sur deux) :
  // attente bornée, Bun arrête ensuite le processus restant.
  await Promise.race([navigateur?.close(), Bun.sleep(10_000)]);
  vite?.kill();
  await serveur?.stop(true);
}, 30_000);

// Textes français visibles (hors contenu et journaux marqués), page courante.
async function francais(page: Page): Promise<string[]> {
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const FR = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|et|est|pour|avec|sans|dans|sur|au|aux|ou|ce|cette|pas|déjà|tes|ton|scène|aucun|aucune|projets|réglages|navigateur|fichier|erreur|enregistrer|ajouter)\b/i;
    const exclu = (el: Element) => !!el.closest('[translate="no"], [lang="fr"], .zone-apercu, script, style');
    const vus: string[] = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const el = w.currentNode.parentElement;
      const t = w.currentNode.textContent?.trim();
      if (el && t && !exclu(el)) vus.push(t);
    }
    for (const el of document.querySelectorAll("[title], [aria-label], [placeholder], img[alt], optgroup[label]")) {
      if (exclu(el)) continue;
      for (const a of ["title", "aria-label", "placeholder", "alt", "label"]) { const v = el.getAttribute(a); if (v) vus.push(v); }
    }
    return [...new Set(vus.filter((t) => FR.test(t)))];
  });
}

// Le parcours commun aux deux studios ; `ici` : où l'on est, pour lire l'échec.
async function parcourir(page: Page, base: string, local: boolean) {
  const restes: Record<string, string[]> = {};
  const voir = async (ici: string) => { const r = await francais(page); if (r.length) restes[ici] = r; };

  await page.goto(base);
  await page.waitForSelector(".accueil", { timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
  await page.waitForSelector("text=What should the film start from?");
  await voir("accueil");
  await page.click("button[role=tab]:has-text('Templates')");
  // Le studio web n'a pas encore les modèles (création de film à venir) : la liste reste vide.
  if (local) await page.waitForSelector("text=Product launch");
  await voir("accueil, modèles");
  // Un zip qui n'en est pas un : l'erreur du moteur arrive traduite.
  await page.setInputFiles("input[type=file][accept*=zip]", { name: "projet.zip", mimeType: "application/zip", buffer: Buffer.from("pas un zip") });
  await page.waitForSelector(".erreur");
  expect(await page.textContent(".erreur")).toMatch(/^import refused: unreadable zip/);
  await voir("accueil, import refusé");

  await page.goto(`${base}#/nouveau`);
  await page.waitForSelector("text=Starting point");
  await page.click("text=Guided brief");
  await page.click("text=The AI model writes a spoken line for each scene");
  await voir("nouveau film");

  for (const r of ["films", "bibliotheque", "marques", "medias", "reglages/general", "reglages/voix", "reglages/generation", "reglages/integrations", "reglages/couts", "reglages/stockage", "reglages/a-propos", ...(local ? [] : ["reglages/claude"])]) {
    await page.goto(`${base}#/${r}`);
    await page.waitForSelector(".page");
    await voir(r);
  }

  await page.goto(`${base}#/bright-desk`);
  await page.waitForSelector(".inspecteur", { timeout: 30_000 });
  await voir("studio, scène 1");
  // Scène 2 : le défaut du contrôle de mise en page, traduit (le studio web n'a pas encore ce contrôle : lint nul).
  await page.click(".bloc-scene:nth-child(2) .bloc-corps");
  if (local) await page.waitForSelector("text=goes outside the frame on the right (30 px), shorten it");
  await voir("studio, scène 2");
  await page.click(".bloc-scene:nth-child(4) .bloc-corps");
  await voir("studio, scène étapes");
  await page.click("button:has-text('Rewrite with AI')");
  await voir("studio, réécrire");
  for (const onglet of ["Style", "Audio", "Media", "Export"]) {
    await page.click(`.onglets button:has-text('${onglet}')`);
    await voir(`studio, onglet ${onglet}`);
  }

  // Réglages : passer en français, puis revenir en anglais.
  await page.goto(`${base}#/reglages/general`);
  await page.selectOption("select:has(option[value=auto])", "fr");
  await page.waitForSelector("h1:has-text('Réglages')");
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("fr");
  await page.selectOption("select:has(option[value=auto])", "en");
  await page.waitForSelector("h1:has-text('Settings')");
  return restes;
}

describe("studio en anglais", () => {
  test("studio local : parcours complet sans texte français", async () => {
    const page = await navigateur.newPage({ locale: "en-US" });
    const restes = await parcourir(page, `http://127.0.0.1:${serveur.port}/`, true);
    expect(restes).toEqual({});
    await page.close();
  }, 120_000);

  test("studio web : parcours complet sans texte français", async () => {
    const page = await (await navigateur.newContext({ locale: "en-US" })).newPage();
    await page.goto(`http://127.0.0.1:${PORT_WEB}/`);
    await page.waitForSelector(".accueil", { timeout: 30_000 });
    await page.setInputFiles("input[type=file][accept*=zip]", { name: "bright-desk.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) });
    await page.waitForURL(/#\/bright-desk$/, { timeout: 15_000 });
    const restes = await parcourir(page, `http://127.0.0.1:${PORT_WEB}/`, false);
    expect(restes).toEqual({});
    await page.context().close();
  }, 120_000);
});
