// Prise en main (23/12) : le premier film guidé, de l'accueil sans film au MP4 téléchargé, joué dans Chrome sur le
// studio local. Le modèle et le rendu sont simulés par le `lancer` du test (storyboard et film.mp4 écrits après un court
// délai) : aucun appel au modèle, aucun rendu. Chaque clic est compté ; le compte est écrit dans la sortie du test.
// Deux chemins : depuis un site (fr-FR, 1440 px) et depuis un brief (en-US, 390 px). Puis le guide fermé ne revient pas,
// se relance depuis « Comment ça marche », et le studio web montre le même accueil. Captures si MS_CAPTURES est posé.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { DONS } from "../src/libre";
import { creerApi } from "../src/serveur/api";
import { construireUi } from "../scripts/serveur";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";

const RACINE = join(import.meta.dir, "..");
const JETON = "jeton-de-la-prise-en-main-01";
const CAPTURES = process.env.MS_CAPTURES ?? "";
const PORT_WEB = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
let films: string;
let serveur: ReturnType<typeof Bun.serve>;
let vite: ReturnType<typeof servirStudioWeb>;
let navigateur: Browser;
let base: string;
let mp4: string;

// Ce que le modèle aurait écrit : trois scènes valides, police du dépôt.
function ecrireStoryboard(d: string, titre: string) {
  mkdirSync(join(d, "polices"), { recursive: true });
  copyFileSync(join(RACINE, "polices/figtree/figtree-variable.woff2"), join(d, "polices/figtree.woff2"));
  if (!existsSync(join(d, "etude.json"))) writeFileSync(join(d, "etude.json"), JSON.stringify({ url: "https://exemple.fr", titre, palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" }, images: [] }));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({
    da: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e", police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree.woff2" }] }, logo: null, logoFond: null },
    format: "16:9", musique: null, maquettes: "plat", voixOff: null,
    scenes: [
      { type: "accroche", duree: 3, lignes: ["Des escaliers sur mesure"] },
      { type: "accroche", duree: 3, lignes: ["Posés en une journée"] },
      { type: "fin", duree: 3, marque: "Exemple", phrase: "Demandez un devis.", cta: "exemple.fr" },
    ],
  }));
}

// `lancer` simulé : le travail se termine après un court délai, avec ce que le moteur aurait écrit.
const termines: string[] = []; // dossiers des travaux finis
function lancer(args: string[], fin: () => void) {
  const [commande] = args;
  const d = args.find((a) => a.startsWith(films)) ?? "";
  setTimeout(() => {
    if (commande === "film" || commande === "storyboard") ecrireStoryboard(d, "Exemple");
    if (commande === "rendre") {
      copyFileSync(mp4, join(d, "film.mp4"));
      writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "16:9", qualite: "1080p", images: 225, secondesDeCalcul: "9,0", son: null, credit: null, problemes: [] }));
    }
    termines.push(d);
    fin();
  }, commande === "lint" ? 10 : 1200);
}

beforeAll(async () => {
  construireUi();
  construireStudioWeb({ siBesoin: true });
  films = mkdtempSync(join(tmpdir(), "ms-prise-en-main-"));
  mp4 = join(films, ".film-test.mp4");
  Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=25:duration=1", "-pix_fmt", "yuv420p", mp4]);
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: creerApi({ racine: films, ui: join(RACINE, "ui/dist"), jeton: JETON, lancer }) });
  base = `http://127.0.0.1:${serveur.port}/`;
  vite = servirStudioWeb(PORT_WEB);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT_WEB}`)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome" });
  if (CAPTURES) mkdirSync(CAPTURES, { recursive: true });
}, 240_000);

afterAll(async () => {
  await Promise.race([navigateur?.close(), Bun.sleep(10_000)]);
  vite?.kill();
  await serveur?.stop(true);
}, 30_000);

// Le tuto de bienvenue s'ouvre au premier accueil : déjà vu ici, sauf dans ses propres tests.
async function page(locale: string, largeur: number, tutoVu = true): Promise<Page> {
  const c = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, locale, acceptDownloads: true });
  if (tutoVu) await c.addInitScript(() => localStorage.setItem("ms-tuto", "1"));
  return c.newPage();
}
const capture = async (p: Page, nom: string) => { if (CAPTURES) { await p.waitForTimeout(350); await p.screenshot({ path: join(CAPTURES, `${nom}.png`) }); } };
const bulle = (p: Page) => p.locator(".visite-bulle");
const titreBulle = async (p: Page, attendu: string) => { await p.waitForFunction((t) => document.querySelector(".visite-bulle h2")?.textContent === t, attendu, { timeout: 15_000 }); };
const debordement = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// Un clic compté.
function compteur() {
  let n = 0;
  return { clic: async (l: Locator) => { await l.click(); n++; }, total: () => n };
}

// F4 (23/12) : le film d'exemple est la meilleure preuve de l'accueil. À 1440 px, à côté de la promesse sur environ
// 45 % de la fenêtre ; à 390 px, pleine largeur sous la promesse. Muet, contrôles natifs atteignables au clavier.
describe("accueil : le film d'exemple en vedette", () => {
  test.each([["fr-FR", 1440], ["en-US", 1440], ["fr-FR", 390]] as const)("%s à %d px", async (locale, largeur) => {
    const p = await page(locale, largeur);
    await p.goto(base);
    await p.waitForSelector(".bienvenue video");
    const m = await p.evaluate(() => {
      const v = document.querySelector(".bienvenue video") as HTMLVideoElement;
      const r = v.getBoundingClientRect(), h1 = document.querySelector(".bienvenue h1")!.getBoundingClientRect();
      const texte = document.querySelector(".bienvenue-texte")!.getBoundingClientRect();
      return { l: r.width, haut: r.top, gauche: r.left, h1Bas: h1.bottom, texteDroite: texte.right, texteLargeur: texte.width, muet: v.muted, controles: v.controls, tab: v.tabIndex, nom: v.getAttribute("aria-label") ?? "", debord: document.documentElement.scrollWidth - innerWidth };
    });
    expect(m.debord).toBe(0);
    expect(m.muet).toBe(true);
    expect(m.controles).toBe(true);
    expect(m.tab).toBeGreaterThanOrEqual(0);
    expect(m.nom.length).toBeGreaterThan(5);
    if (largeur === 1440) {
      expect(m.l).toBeGreaterThanOrEqual(0.4 * largeur);
      expect(m.gauche).toBeGreaterThanOrEqual(m.texteDroite); // à côté de la promesse
    } else {
      expect(m.l).toBeGreaterThanOrEqual(largeur - 40);
      expect(m.haut).toBeGreaterThan(m.h1Bas); // sous la promesse
    }
    await p.context().close();
  });
});

// Démarrage seul (décision d'Alexis, 23/12) : au tout premier lancement (aucun film, « ms-visite » jamais posé), l'accueil
// s'affiche d'abord ; le guide démarre à l'étape 1 dès le premier pas vers Nouveau film. Fermé ou fini, il ne revient
// pas ; un état déjà posé (un test, une autre visite) l'empêche ; un lien direct vers Nouveau film ne le lance pas.
const sansGuide = async (p: Page) => { await p.waitForTimeout(600); expect(await p.locator(".visite-bulle, .visite-pastille").count()).toBe(0); };
const etatGuide = (p: Page) => p.evaluate(() => localStorage.getItem("ms-visite"));

describe("tuto de bienvenue", () => {
  test("s'ouvre seul au premier accueil, focus sur Suivant, clavier, puis lance le guide ; ne revient pas", async () => {
    const p = await page("fr-FR", 1440, false);
    await p.goto(base);
    await p.waitForSelector(".tuto[open]");
    expect(await p.evaluate(() => document.activeElement?.textContent)).toBe("Suivant");
    expect(await p.textContent(".tuto h2")).toBe("Pars d’un site ou d’une idée");
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowLeft");
    expect(await p.textContent(".tuto .visite-compte")).toBe("1 sur 4");
    for (let i = 0; i < 3; i++) await p.click(".tuto .principal");
    await p.click(".tuto .principal"); // « Faire mon premier film »
    await titreBulle(p, "Le point de départ");
    expect(await p.locator(".tuto").count()).toBe(0);
    await p.goto(base);
    await p.waitForSelector(".bienvenue h1");
    await p.waitForTimeout(400);
    expect(await p.locator(".tuto").count()).toBe(0);
    await p.context().close();
  }, 60_000);

  test("Échap le ferme pour de bon ; « Comment ça marche » le rouvre ; rien ne déborde à 390 px", async () => {
    const p = await page("en-US", 390, false);
    await p.goto(base);
    await p.waitForSelector(".tuto[open]");
    expect(await debordement(p)).toBe(0);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".tuto", { state: "detached" });
    expect(await p.evaluate(() => localStorage.getItem("ms-tuto"))).toBe("1");
    await p.goto(`${base}#/aide`);
    await p.getByRole("button", { name: "Watch the tour" }).click();
    await p.waitForSelector(".tuto[open]");
    await p.goto(`${base}#/nouveau`);
    await p.waitForSelector(".choix-source");
    expect(await p.locator(".tuto").count()).toBe(0);
    await p.context().close();
  }, 60_000);
});

describe("éditeur : annuler et rétablir", () => {
  test("boutons et clavier, gardés après un enregistrement, vidés quand le moteur réécrit le storyboard", async () => {
    const d = join(films, "histo");
    mkdirSync(d, { recursive: true });
    ecrireStoryboard(d, "Histo");
    const p = await page("fr-FR", 1440);
    await p.goto(`${base}#/histo`);
    const defaire = p.getByRole("button", { name: "Annuler", exact: true }), refaire = p.getByRole("button", { name: "Rétablir", exact: true });
    const actif = () => p.locator(".actions-studio .segmente [aria-pressed=true], .actions-studio .segmente .actif, .actions-studio .segmente [aria-checked=true]").first().textContent();
    await defaire.waitFor();
    expect(await defaire.isDisabled()).toBe(true);
    await p.getByText("9:16", { exact: true }).first().click();
    expect(await actif()).toBe("9:16");
    await defaire.click();
    expect(await actif()).toBe("16:9");
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.keyboard.press("Meta+Shift+z");
    expect(await actif()).toBe("9:16");
    await p.keyboard.press("Meta+s");
    await p.waitForSelector(".etat-enregistre");
    await p.waitForTimeout(600);
    expect(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")).format).toBe("9:16");
    expect(await defaire.isDisabled()).toBe(false);
    await p.keyboard.press("Meta+z");
    expect(await actif()).toBe("16:9");
    expect(await refaire.isDisabled()).toBe(false);
    await p.keyboard.press("Meta+s");
    await p.waitForSelector(".etat-enregistre");
    await p.getByRole("button", { name: "Réécrire avec l’IA" }).click();
    await p.locator(".reecrire .principal, .reecrire button").first().click();
    await p.waitForFunction(() => [...document.querySelectorAll<HTMLButtonElement>(".actions-studio button")].filter((b) => /^(Annuler|Rétablir)$/.test(b.getAttribute("aria-label") ?? "")).every((b) => b.disabled), undefined, { timeout: 15_000 });
    // Boutons figés dès le départ du travail : attendre sa fin, sinon il recrée le dossier après la suppression.
    for (let i = 0; i < 40 && !termines.includes(d); i++) await Bun.sleep(250);
    expect(termines).toContain(d);
    await p.context().close();
    rmSync(d, { recursive: true, force: true }); // les autres parcours partent d'un accueil sans film
  }, 60_000);
});

describe("page Crédits", () => {
  test.each([["fr-FR", 1440, "Faire un don"], ["en-US", 390, "Donate"]] as const)("%s à %d px : le don, les sponsors, les licences", async (locale, largeur, don) => {
    const p = await page(locale, largeur);
    await p.goto(`${base}#/credits`);
    await p.waitForSelector(".soutien");
    expect(await p.getByRole("list", { name: don }).getByRole("link").evaluateAll((l) => l.map((a) => a.getAttribute("href")))).toEqual(DONS.map((d) => d.lien));
    expect(await p.locator(".briques li").count()).toBeGreaterThan(8);
    expect(await p.locator(".mentions li").count()).toBeGreaterThan(3);
    expect(await debordement(p)).toBe(0);
    await p.context().close();
  }, 60_000);
});

describe("guide : démarre seul au premier lancement", () => {
  test("l'accueil d'abord, puis l'étape 1 dès « Nouveau film » ; Échap le ferme pour de bon", async () => {
    const p = await page("fr-FR", 1440);
    await p.goto(base);
    await p.waitForSelector(".bienvenue h1");
    await sansGuide(p);
    expect(await etatGuide(p)).toBeNull();
    await p.click(".lanceur button[type=submit]");
    await titreBulle(p, "Le point de départ");
    expect(await p.locator('.visite-bulle[aria-modal="false"]').count()).toBe(1);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".visite-bulle", { state: "detached" });
    expect(JSON.parse((await etatGuide(p)) ?? "{}").fini).toBe(true);
    await p.goto(base);
    await p.waitForSelector(".bienvenue h1");
    await p.click(".lanceur button[type=submit]");
    await p.waitForSelector("text=Point de départ");
    await sansGuide(p);
    await p.reload();
    await p.waitForSelector("text=Point de départ");
    await sansGuide(p);
    await p.context().close();
  }, 60_000);

  test("état déjà posé : rien ne s'ouvre seul", async () => {
    const p = await page("en-US", 390);
    await p.addInitScript(() => localStorage.setItem("ms-visite", JSON.stringify({ etape: "depart", fini: true })));
    await p.goto(base);
    await p.waitForSelector(".bienvenue h1");
    await p.click(".lanceur button[type=submit]");
    await p.waitForSelector(".choix-source");
    await sansGuide(p);
    await p.context().close();
  }, 60_000);

  test("lien direct vers Nouveau film, sans passer par l'accueil : rien ne s'ouvre seul", async () => {
    const p = await page("fr-FR", 1440);
    await p.goto(`${base}#/nouveau`);
    await p.waitForSelector("text=Point de départ");
    await sansGuide(p);
    expect(await etatGuide(p)).toBeNull();
    await p.context().close();
  }, 60_000);

  test("studio web : même démarrage depuis l'accueil", async () => {
    const p = await page("fr-FR", 1440);
    await p.goto(`http://127.0.0.1:${PORT_WEB}/`);
    await p.waitForSelector(".bienvenue h1", { timeout: 30_000 });
    await sansGuide(p);
    await p.click(".lanceur button[type=submit]");
    await titreBulle(p, "Le point de départ");
    await p.context().close();
  }, 60_000);
});

describe("premier film guidé, studio local", () => {
  test("depuis un site, en français à 1440 px : de l'accueil au MP4 téléchargé", async () => {
    const p = await page("fr-FR", 1440);
    const { clic, total } = compteur();
    await p.goto(base);
    await p.waitForSelector(".bienvenue h1");
    expect(await p.textContent(".bienvenue h1")).toBe("Un site ou une idée devient un film de lancement");
    await p.waitForSelector(".etat-modele");
    expect(await p.locator("h1").count()).toBe(1);
    await capture(p, "local-fr-1440-1-accueil");

    await clic(p.getByRole("button", { name: "Faire mon premier film, guidé" }));
    await titreBulle(p, "Le point de départ");
    // Focus posé sur la bulle, cible entourée.
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("visite-titre");
    expect(await p.locator('[data-visite="depart"].visite-cible').count()).toBe(1);
    await capture(p, "local-fr-1440-2-depart");
    await p.fill('input[type="url"]', "https://exemple.fr");
    await clic(bulle(p).getByRole("button", { name: "Suivant" }));
    await titreBulle(p, "Le modèle de film");
    await clic(bulle(p).getByRole("button", { name: "Suivant" }));
    await titreBulle(p, "Durée et format");
    await capture(p, "local-fr-1440-3-duree");
    await clic(bulle(p).getByRole("button", { name: "Suivant" }));
    await titreBulle(p, "Lancer le film");
    // Étape d'action : pas de Suivant, c'est le vrai bouton qui fait avancer.
    expect(await bulle(p).getByRole("button", { name: "Suivant" }).count()).toBe(0);
    await clic(p.locator('[data-visite="creer"]'));

    await titreBulle(p, "Le storyboard s’écrit");
    await capture(p, "local-fr-1440-4-preparation");
    await titreBulle(p, "Les scènes");
    await capture(p, "local-fr-1440-5-scenes");
    await clic(p.locator(".bloc-scene:nth-child(2) .bloc-corps"));
    await clic(bulle(p).getByRole("button", { name: "Suivant" }));
    await titreBulle(p, "Modifier en le demandant");
    await capture(p, "local-fr-1440-6-demande");
    await clic(bulle(p).getByRole("button", { name: "Suivant" }));
    await titreBulle(p, "Exporter");
    await clic(p.locator('[data-visite="exporter"]'));
    await titreBulle(p, "Rendre le MP4");
    await capture(p, "local-fr-1440-7-rendre");
    await clic(p.locator('[data-visite="rendre"]'));
    await titreBulle(p, "Ton film est prêt");
    await capture(p, "local-fr-1440-8-telecharger");
    const telechargement = p.waitForEvent("download");
    await clic(p.locator('[data-visite="telecharger"]'));
    expect((await telechargement).suggestedFilename()).toBe("exemple-fr.mp4");
    await p.waitForSelector(".visite-bulle", { state: "detached" });

    // Aide contextuelle : la timeline s'explique.
    await p.click('.bande-entete .aide-bouton');
    await p.waitForSelector(".bande-entete .aide-texte:not([hidden])");
    expect(await p.textContent(".bande-entete .aide-texte")).toContain("Chaque bloc est une scène");
    await capture(p, "local-fr-1440-9-aide-timeline");
    await p.keyboard.press("Escape");
    expect(await p.locator(".bande-entete .aide-texte:not([hidden])").count()).toBe(0);

    console.log(`prise en main, depuis un site : ${total()} clics jusqu'au MP4 téléchargé (dont 5 sur le guide : Suivant)`);
    expect(total()).toBeLessThanOrEqual(12);
    // Fini : ni bulle ni pastille, même après rechargement.
    await p.goto(base);
    await p.waitForSelector(".accueil");
    await p.waitForTimeout(500);
    expect(await p.locator(".visite-bulle, .visite-pastille").count()).toBe(0);
    await p.context().close();
  }, 120_000);

  test("depuis un brief, en anglais à 390 px : bulle en bas d'écran, rien ne déborde", async () => {
    const p = await page("en-US", 390);
    const { clic, total } = compteur();
    await p.goto(`${base}#/`);
    // Un film existe déjà (test précédent) : l'accueil sans film n'apparaît qu'avec une liste vide, on passe par l'aide.
    await p.goto(`${base}#/aide`);
    await p.waitForSelector(".page-aide h1");
    expect(await p.textContent(".page-aide h1")).toBe("How it works");
    expect(await debordement(p)).toBeLessThanOrEqual(0);
    await capture(p, "local-en-390-0-aide");
    await clic(p.getByRole("button", { name: "Restart the first film guide" }));
    await titreBulle(p, "Starting point");
    expect(await p.locator(".visite-bulle.docke").count()).toBe(1);
    await clic(p.getByRole("button", { name: "A brief" }));
    await p.fill('input[required]:not([type="url"])', "Open day in March");
    await p.fill("textarea", "Open day at the workshop, March 14, call to book a visit.");
    await capture(p, "local-en-390-1-depart");
    expect(await debordement(p)).toBeLessThanOrEqual(0);
    for (const t of ["Film template", "Length and format", "Start the film"]) { await clic(bulle(p).getByRole("button", { name: "Next" })); await titreBulle(p, t); }
    await clic(p.locator('[data-visite="creer"]'));
    await titreBulle(p, "Write the storyboard");
    await capture(p, "local-en-390-2-ecrire");
    await clic(p.locator('[data-visite="ecrire-storyboard"]'));
    await titreBulle(p, "Scenes");
    await capture(p, "local-en-390-3-scenes");
    await clic(bulle(p).getByRole("button", { name: "Next" }));
    await titreBulle(p, "Change it by asking");
    await clic(bulle(p).getByRole("button", { name: "Next" }));
    await titreBulle(p, "Export");
    await clic(p.locator('[data-visite="exporter"]'));
    await titreBulle(p, "Render the MP4");
    await clic(p.locator('[data-visite="rendre"]'));
    await titreBulle(p, "Your film is ready");
    await capture(p, "local-en-390-4-pret");
    const telechargement = p.waitForEvent("download");
    await clic(p.locator('[data-visite="telecharger"]'));
    await telechargement;
    console.log(`prise en main, depuis un brief : ${total()} clics jusqu'au MP4 téléchargé (dont 5 sur le guide)`);
    expect(total()).toBeLessThanOrEqual(12);
    await p.context().close();
  }, 120_000);

  test("Échap ferme le guide pour de bon ; hors de son écran il se réduit en pastille", async () => {
    const p = await page("fr-FR", 1440);
    await p.goto(`${base}#/aide`);
    await p.getByRole("button", { name: "Refaire le guide du premier film" }).click();
    await titreBulle(p, "Le point de départ");
    await p.goto(`${base}#/films`);
    await p.waitForSelector(".visite-pastille");
    expect(await p.textContent(".visite-pastille")).toContain("Reprendre le guide (1 sur 10)");
    await p.click(".visite-pastille button:first-child");
    await titreBulle(p, "Le point de départ");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".visite-bulle", { state: "detached" });
    await p.reload();
    await p.waitForSelector("text=Point de départ");
    await p.waitForTimeout(500);
    expect(await p.locator(".visite-bulle, .visite-pastille").count()).toBe(0);
    await p.context().close();
  }, 60_000);
});

describe("accueil sans film, studio web", () => {
  test("on part d'un brief, la clé se saisit dans les réglages, le guide ouvre Nouveau film sur « Un brief »", async () => {
    for (const [locale, largeur] of [["fr-FR", 1440], ["en-US", 390]] as const) {
      const p = await page(locale, largeur);
      await p.goto(`http://127.0.0.1:${PORT_WEB}/`);
      await p.waitForSelector(".bienvenue h1", { timeout: 30_000 });
      await p.waitForSelector(".etat-modele");
      const texte = await p.locator(".bienvenue").innerText();
      if (locale === "fr-FR") {
        expect(texte).toContain("Décris ton film en une phrase");
        expect(texte).toContain("Saisir ma clé dans les réglages");
        expect(texte).not.toContain("L’étude du site");
      } else {
        expect(texte).toContain("Describe your film in one sentence");
        expect(texte).toContain("Enter my key in settings");
      }
      expect(await debordement(p)).toBeLessThanOrEqual(0);
      await capture(p, `web-${locale}-${largeur}-accueil`);
      await p.locator(".bienvenue .principal").click();
      await p.waitForSelector(".visite-bulle h2");
      expect(await p.getAttribute('.choix-source button[aria-pressed="true"]', "aria-pressed")).toBe("true");
      expect(await p.locator('.choix-source button[aria-pressed="true"]').innerText()).toMatch(/Un brief|A brief/);
      await capture(p, `web-${locale}-${largeur}-depart`);
      await p.context().close();
    }
  }, 120_000);
});
