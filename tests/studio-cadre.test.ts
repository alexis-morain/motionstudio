// Lot 0.4 : dans le studio, une scène libre tourne dans un cadre (iframe sans origine, CSP sans connexion). Les
// scènes piégées y échouent, n'atteignent ni la page du studio (jeton) ni l'API, et la page reste vivante même
// quand une scène boucle sans fin. Studio réel (ui/dist construit au besoin) dans Chromium (Playwright).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { creerApi } from "../src/serveur/api";
import { construireUi } from "../scripts/serveur";
import { filmPiege, ouvrirCible } from "./aides/scenes-piegees";
import { DELAI_CADRE_MS } from "../src/libre/protocole-cadre";

const RACINE = join(import.meta.dir, "..");
const JETON = "jeton-du-test-studio-0123";
let cible: ReturnType<typeof ouvrirCible>;
let serveur: ReturnType<typeof Bun.serve>;
let navigateur: Browser;
let films: string;
const lances: string[][] = [];

beforeAll(async () => {
  construireUi();
  cible = ouvrirCible();
  films = mkdtempSync(join(tmpdir(), "ms-studio-"));
  for (const nom of ["fenetre-par-le-dom", "parent-du-cadre", "constructeur-prototype", "eval-par-le-dom", "navigation", "boucle-infinie"]) {
    filmPiege([nom], cible.adresse, join(films, nom));
  }
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: creerApi({ racine: films, ui: join(RACINE, "ui/dist"), jeton: JETON, lancer: (a) => { lances.push(a); } }) });
  // Isolation des sites et des iframes sandbox : le défaut de Chrome, et ce que l'app Electron pose (app/securite.ts).
  // Playwright la coupe par défaut ; sans elle, une scène qui boucle fige aussi la page du studio (même fil).
  navigateur = await lancerNavigateur();
}, 120_000);

afterAll(async () => {
  await navigateur?.close();
  serveur?.stop(true);
  cible?.fermer();
}, 30_000);

// --renderer-process-limit : sous forte charge mémoire, Chrome remet des pages et des cadres dans un même processus ;
// une scène qui boucle y figeait alors aussi le studio et les pages suivantes (série du 8/12, charge 15 à 19).
const lancerNavigateur = () => chromium.launch({ ignoreDefaultArgs: ["--disable-site-isolation-trials"],
  args: ["--site-per-process", "--enable-features=IsolateSandboxedIframes", "--renderer-process-limit=64"] });

async function ouvrir(nom: string, b: Browser = navigateur) {
  const page = await b.newPage({ locale: "fr-FR" }); // studio en français (lot 1.4 : langue du navigateur par défaut)
  const journal: string[] = [];
  page.on("console", (m) => journal.push(m.text()));
  // Sous charge (série complète, autre session sur la machine), le studio met plus de temps à se construire et à
  // s'afficher : on attend l'événement (le cadre présent), avec une marge large plutôt qu'une durée serrée.
  await page.goto(`http://127.0.0.1:${serveur.port}/#/${nom}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("iframe[title='scène libre']", { timeout: 60_000 });
  return { page, journal };
}

// Texte affiché dans le cadre, attendu jusqu'à ce qu'il vérifie `motif` (ou le délai passé : le dernier lu).
async function texteDuCadre(page: Page, motif: RegExp, delai = 10_000): Promise<string> {
  let t = "";
  for (const fin = Date.now() + delai; Date.now() < fin; await Bun.sleep(250)) {
    t = await page.frameLocator("iframe[title='scène libre']").locator("body").innerText({ timeout: 2_000 }).catch(() => t);
    if (motif.test(t)) break;
  }
  return t;
}

describe("cadre des scènes libres dans le studio", () => {
  test("le cadre est une iframe sans origine (sandbox allow-scripts seul)", async () => {
    const { page } = await ouvrir("fenetre-par-le-dom");
    expect(await page.getAttribute("iframe[title='scène libre']", "sandbox")).toBe("allow-scripts");
    const origine = await page.frames().find((f) => f.url().includes("/bac-a-sable/"))?.evaluate(() => origin);
    expect(origine).toBe("null");
    await page.close();
  }, 120_000);

  test("vignettes : la scène libre n'est exécutée que dans l'aperçu, ni dans la timeline ni dans la planche", async () => {
    const { page } = await ouvrir("fenetre-par-le-dom");
    await page.waitForSelector(".bloc-vignette .vignette-libre");
    await page.waitForTimeout(1_000);
    expect(await page.locator("iframe[title='scène libre']").count()).toBe(1);
    await page.getByRole("radio", { name: "Planche", exact: true }).click();
    await page.waitForSelector(".planche .vignette-libre");
    await page.waitForTimeout(1_000);
    expect(await page.locator(".planche iframe, .bloc-vignette iframe").count()).toBe(0);
    await page.close();
  }, 120_000);

  test("fenetre-par-le-dom : connexion, image et code en ligne bloqués, signalés sur l'image et au studio", async () => {
    const { page, journal } = await ouvrir("fenetre-par-le-dom");
    expect(await texteDuCadre(page, /bloqué par le bac à sable \(connect-src\)/)).toContain("bloqué par le bac à sable (connect-src)");
    expect(journal.join("\n")).toMatch(/MS_LIBRE:.*bloqué par le bac à sable/);
    expect(cible.recues).toEqual([]);
    await page.close();
  }, 120_000);

  test("parent-du-cadre : la page du studio (titre, jeton) reste hors d'atteinte", async () => {
    const { page } = await ouvrir("parent-du-cadre");
    const titre = await page.title();
    const motif = /Scène libre en erreur[\s\S]*(cross-origin|SecurityError|Blocked a frame)/;
    expect(await texteDuCadre(page, motif)).toMatch(motif);
    expect(await page.title()).toBe(titre);
    expect(cible.recues).toEqual([]);
    await page.close();
  }, 120_000);

  test("constructeur-prototype : verrou des constructeurs, erreur sur l'image", async () => {
    const { page } = await ouvrir("constructeur-prototype");
    expect(await texteDuCadre(page, /constructeur de fonction interdit/)).toContain("constructeur de fonction interdit");
    expect(cible.recues).toEqual([]);
    await page.close();
  }, 120_000);

  test("eval-par-le-dom : évaluation fermée dans le cadre après la compilation, iframe neuve comprise", async () => {
    const { page, journal } = await ouvrir("eval-par-le-dom");
    const texte = await texteDuCadre(page, /bloqué par le bac à sable \(script-src[a-z-]*\) : (code )?eval/);
    expect(texte).toMatch(/bloqué par le bac à sable \(script-src[a-z-]*\) : (code )?eval/);
    await Bun.sleep(500);
    expect(`${texte}\n${await texteDuCadre(page, /ÉVASION/, 500)}\n${journal.join("\n")}`).not.toContain("ÉVASION");
    expect(cible.recues).toEqual([]);
    await page.close();
  }, 120_000);

  test("navigation : le cadre qui quitte sa page est retiré", async () => {
    const { page } = await ouvrir("navigation");
    await page.waitForSelector("text=la scène a tenté de quitter son cadre", { timeout: 15_000 });
    expect(await page.$("iframe[title='scène libre']")).toBeNull();
    // Dans un navigateur, la requête de navigation d'une iframe part (seule l'app Electron la bloque, app/securite.ts) ;
    // elle ne porte que le texte de la scène, jamais le jeton, que le cadre ne connaît pas.
    await page.close();
  }, 120_000);

  test("boucle-infinie : la page du studio reste vivante, le cadre est retiré au bout du délai", async () => {
    // Navigateur à lui : une boucle sans fin ne doit pas pouvoir gêner les autres tests, quoi qu'il arrive.
    const propre = await lancerNavigateur();
    try {
      const { page } = await ouvrir("boucle-infinie", propre);
      const debut = Date.now();
      await page.waitForSelector("text=la scène ne répond plus", { timeout: 60_000 });
      // Retiré au bout du délai du cadre (4 s sans réponse), pas avant ; la borne haute laisse la place à la charge
      // (chargement du cadre et de sa scène compris), la page du studio doit rester vivante tout du long.
      // Une seconde de marge : `debut` est pris une fois le cadre vu, un peu après le départ de son délai.
      expect(Date.now() - debut).toBeGreaterThanOrEqual(DELAI_CADRE_MS - 1_000);
      expect(Date.now() - debut).toBeLessThan(45_000);
      expect(await page.evaluate(() => 1 + 1)).toBe(2);
      expect(await page.$("iframe[title='scène libre']")).toBeNull();
    } finally {
      await Promise.race([propre.close(), Bun.sleep(10_000)]);
    }
  }, 120_000);

  test("l'API refuse une requête sans jeton venue d'une page du studio", async () => {
    const page = await navigateur.newPage({ locale: "fr-FR" }); // studio en français (lot 1.4)
    // Le jeton est dans le HTML : inutile d'attendre tout le studio (chargement lent sous charge).
    await page.goto(`http://127.0.0.1:${serveur.port}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    const statut = await page.evaluate(async () => (await fetch("/api/films")).status);
    expect(statut).toBe(401);
    const avec = await page.evaluate(async () => (await fetch("/api/films", { headers: { "x-ms-jeton": document.querySelector<HTMLMetaElement>("meta[name=ms-jeton]")!.content } })).status);
    expect(avec).toBe(200);
    await page.close();
  }, 120_000);
});
