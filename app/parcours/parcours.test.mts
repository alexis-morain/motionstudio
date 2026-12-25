// Parcours de l'app de bureau (lot 0.3), joué par Playwright : l'app démarre son moteur, ouvre le studio dans sa
// fenêtre (sécurité du lot 0.4), montre un film de référence copié dans ses données, le rend par le moteur web dans
// une fenêtre de l'app, identique au rendu serveur (SSIM) ; des scènes piégées rendues par la même fenêtre n'en
// sortent pas ; les réglages Claude.
// L'app installée a ses fusibles (pas de --inspect) : Playwright s'y branche par le port de débogage de Chromium
// (connectOverCDP), sans accès au processus principal ; les réglages s'ouvrent au démarrage (MS_OUVRIR_REGLAGES).
// Lancé par Node (node:test) : sous Bun, Playwright ne se connecte pas à Electron (essayé le 8/12).
//   node --test app/parcours/                 app lancée depuis le dépôt (après `bun app/construire.ts --principal`)
//   MS_APP_EXE=<…>/MotionStudio.app/Contents/MacOS/MotionStudio node --test app/parcours/    l'app installée
// Données dans un dossier temporaire (MS_DONNEES_APP) ; le Chrome de Remotion déjà téléchargé est réutilisé.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright";

const APP = join(import.meta.dirname, "..");
const DEPOT = join(APP, "..");
const FILMS_ALEXIS = process.env.MS_FILMS_SOURCE ?? join(DEPOT, "films");
const SOURCE = join(FILMS_ALEXIS, "ref-phase1");
// Rendu serveur de ref-phase1 avec le code du lot W1 (référence des comparaisons du lot W).
const REFERENCE = process.env.MS_REFERENCE_SERVEUR ?? join(FILMS_ALEXIS, "ref-serveur-031/film.mp4");
const NOM = "ref-phase1-app";
const PIEGE = "pieges-app";
const DONNEES = mkdtempSync(join(tmpdir(), "ms-app-"));
const FILM = join(DONNEES, "films", NOM);
const pret = existsSync(SOURCE) && (!!process.env.MS_APP_EXE || existsSync(join(APP, "dist/main.cjs")));

// Projet libre : l'app est une version publique, sans compte, filigrane ni limite. Ces variables tentent de la remettre
// en mode local : elles passent au moteur et doivent rester sans effet (la version publique ne les lit pas).
const TENTATIVE_MODE_LOCAL = { MS_APP_PUBLIQUE: "0", MS_FORFAIT_CLE_PUBLIQUE: "A".repeat(43) };

let processus: ChildProcess;
let navigateur: Browser;
let studio: Page;
let cible: Server;
const recues: string[] = [];
const sorties: string[] = [];

const pages = () => navigateur.contexts().flatMap((c) => c.pages());
const attendre = async <T,>(f: () => T | undefined | null | false, ms: number, quoi: string): Promise<T> => {
  const fin = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > fin) throw new Error(`${quoi} : rien après ${ms / 1000} s`);
    await new Promise((r) => setTimeout(r, 250));
  }
};

// Chrome de Remotion déjà téléchargé dans le dépôt (même recherche que src/installer.ts).
function chromeDuDepot(): string | null {
  for (const base of [join(DEPOT, "node_modules/.remotion/chrome-headless-shell"), join(DEPOT, ".remotion/chrome-headless-shell")]) {
    if (!existsSync(base)) continue;
    for (const f of readdirSync(base, { recursive: true }) as string[]) if (f.endsWith("/chrome-headless-shell") && statSync(join(base, f)).isFile()) return join(base, f);
  }
  return null;
}

// Film de scènes libres piégées (tests/fixtures/scenes-piegees, même montage que tests/aides/scenes-piegees.ts) :
// navigation de la page vers l'extérieur et vers la boucle locale, nouvelle fenêtre, requêtes par le DOM.
function filmPiege(dossier: string, adresseCible: string) {
  const noms = ["navigation", "navigation-cible", "fenetre-surgissante", "fenetre-par-le-dom"];
  mkdirSync(join(dossier, "libres"), { recursive: true });
  for (const n of noms) writeFileSync(join(dossier, "libres", `${n}.tsx`), readFileSync(join(DEPOT, "tests/fixtures/scenes-piegees", `${n}.tsx`), "utf8").replaceAll("__CIBLE__", adresseCible));
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({
    da: { fond: "#ffffff", texte: "#111111", accent: "#d0442c", police: null, logo: null, logoFond: null },
    musique: null, format: "16:9", maquettes: "plat", voixOff: null, sousTitres: false, bruitages: false,
    scenes: [...noms.map((n) => ({ type: "libre", duree: 2.5, intention: `piège ${n}`, props: { titre: "secret-du-client" }, fichier: `libres/${n}.tsx` })),
      { type: "fin", duree: 2.5, marque: "Essai", phrase: "Fin du film.", cta: "essai.example" }],
  }, null, 2));
}

// Rendu demandé à l'API du studio comme le bouton « Rendre le MP4 », depuis la page du studio (jeton de la page).
const demanderRendu = (nom: string) => studio.evaluate(async (n) => {
  const jeton = document.querySelector<HTMLMetaElement>('meta[name="ms-jeton"]')!.content;
  const r = await fetch(`/api/films/${n}/rendu`, { method: "POST", headers: { "content-type": "application/json", "x-ms-jeton": jeton }, body: "{}" });
  return r.status;
}, nom);

async function attendreRendu(dossier: string, ms: number) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    // Le rendu est fini quand le travail n'est plus en cours (la fiche peut venir du web puis du secours serveur).
    const etat = await studio.evaluate(async (n) => {
      const jeton = document.querySelector<HTMLMetaElement>('meta[name="ms-jeton"]')!.content;
      return (await (await fetch(`/api/films/${n}`, { headers: { "x-ms-jeton": jeton } })).json()).travail;
    }, dossier.split("/").pop()!);
    if (!etat && existsSync(join(dossier, "rendu.json"))) return JSON.parse(readFileSync(join(dossier, "rendu.json"), "utf8"));
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`rendu de ${dossier} non fini après ${ms / 1000} s`);
}

before(async () => {
  if (!pret) return;
  cpSync(SOURCE, FILM, { recursive: true, filter: (f) => !/\/(rendus|exports)(\/|$)|\/(film\.mp4|rendu\.json|planche\.png|vignette\.jpg|travail\.log)$/.test(f) });
  cible = createServer((req, res) => { recues.push(`${req.method} ${req.url}`); res.end("ok"); });
  await new Promise<void>((r) => cible.listen(0, "127.0.0.1", () => r()));
  const adresseCible = `http://127.0.0.1:${(cible.address() as { port: number }).port}`;
  filmPiege(join(DONNEES, "films", PIEGE), adresseCible);
  const chrome = process.env.MS_CHROME ?? chromeDuDepot();
  if (chrome) writeFileSync(join(DONNEES, "chrome.txt"), chrome);
  mkdirSync(join(DONNEES, "moteur"), { recursive: true });
  // Port de débogage de Chromium libre, choisi ici.
  const port = await new Promise<number>((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => r(p)); }); });
  const [exe, args] = process.env.MS_APP_EXE ? [process.env.MS_APP_EXE, [] as string[]] : [join(APP, "node_modules/.bin/electron"), [APP]];
  processus = spawn(exe, [...args, `--remote-debugging-port=${port}`], { env: { ...process.env, MS_DONNEES_APP: DONNEES, MS_OUVRIR_REGLAGES: "1", ...TENTATIVE_MODE_LOCAL }, stdio: ["ignore", "pipe", "pipe"] });
  processus.stdout!.on("data", (d) => sorties.push(String(d)));
  processus.stderr!.on("data", (d) => sorties.push(String(d)));
  const fin = Date.now() + 60_000;
  while (!navigateur) {
    try { navigateur = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (e) { if (Date.now() > fin) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
  studio = await attendre(() => pages().find((p) => p.url().startsWith("http://127.0.0.1:")), 90_000, "fenêtre du studio");
}, { timeout: 180_000 });

after(async () => {
  await navigateur?.close().catch(() => {});
  processus?.kill();
  cible?.close();
  if (process.env.MS_GARDER_DONNEES) console.log(`données gardées : ${DONNEES}`);
  else rmSync(DONNEES, { recursive: true, force: true });
});

describe("app de bureau MotionStudio", { skip: !pret }, () => {
  test("le studio s'ouvre dans la fenêtre de l'app, sans Node et sans sortie réseau", { timeout: 30_000 }, async () => {
    assert.equal(new URL(studio.url()).hostname, "127.0.0.1");
    assert.match(await studio.title(), /Motion/);
    assert.equal(await studio.evaluate(() => typeof (window as unknown as { require?: unknown }).require + typeof (window as unknown as { process?: unknown }).process), "undefinedundefined");
    // Toute requête hors du studio local est refusée par la session de l'app (app/securite.ts).
    assert.equal(await studio.evaluate(() => fetch("https://example.com/").then(() => "passée", () => "refusée")), "refusée");
    // Ni navigateur externe ni lanceur : une seule fenêtre de studio, et le studio n'a pas le pont de l'app.
    assert.equal(pages().filter((p) => p.url().startsWith("http://127.0.0.1:")).length, 1);
    assert.equal(await studio.evaluate(() => typeof (window as unknown as { msApp?: unknown }).msApp), "undefined");
  });

  test("le film de référence copié dans les données de l'app est dans la galerie", { timeout: 40_000 }, async () => {
    await studio.waitForSelector(`a[href="#/${NOM}"]`, { timeout: 30_000 });
  });

  test("rendu du film par le moteur web dans une fenêtre de l'app, identique au rendu serveur", { timeout: 300_000 }, async () => {
    await studio.click(`a[href="#/${NOM}"]`);
    await studio.getByRole("button", { name: /Exporter/ }).first().click();
    await studio.getByRole("button", { name: /Rendre le MP4/ }).click();
    // Réglages enregistrés en plein rendu : le moteur n'est relancé qu'à la fin, et la page des réglages le dit.
    const reglages = await attendre(() => pages().find((p) => new URL(p.url()).pathname.endsWith("/pages/reglages.html")), 20_000, "fenêtre des réglages");
    await attendre(() => (/rendu dans une fenêtre de l'app/.test(readFileSync(join(DONNEES, "journaux/app.log"), "utf8")) ? true : undefined), 60_000, "début du rendu");
    const jetonAvant = await studio.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="ms-jeton"]')!.content);
    await reglages.click("#enregistrer");
    await reglages.waitForSelector("#relance:not(.cache)", { timeout: 20_000 });
    const rendu = await attendreRendu(FILM, 240_000);
    await reglages.waitForSelector("#relance", { state: "hidden", timeout: 60_000 });
    // Nouveau moteur (nouveau jeton), et le studio est resté sur le film.
    await studio.waitForFunction((avant) => { const j = document.querySelector<HTMLMetaElement>('meta[name="ms-jeton"]')?.content; return !!j && j !== avant; }, jetonAvant, { timeout: 20_000 });
    assert.equal(new URL(studio.url()).hash.split("?")[0].startsWith(`#/${NOM}`), true, studio.url());
    const journal = existsSync(join(FILM, "travail.log")) ? readFileSync(join(FILM, "travail.log"), "utf8") : "";
    assert.deepEqual(rendu.problemes, [], journal);
    assert.equal(rendu.moteur, "web");
    assert.match(rendu.navigateur, /Electron\/45\./);
    assert.equal(rendu.images, 858);
    // Sans compte : aucun filigrane, aucune limite (la qualité demandée n'est pas ramenée à 720p).
    assert.equal(rendu.forfait, undefined, JSON.stringify(rendu.forfait));
    assert.notEqual(rendu.qualite, undefined);
    assert.ok(existsSync(join(FILM, "planche.png")));
    console.log(`rendu dans l'app : ${rendu.secondesDeCalcul} s de calcul`);
    if (existsSync(REFERENCE)) {
      // Les deux films ramenés à 720p pour la comparaison.
      const r = spawnSync("ffmpeg", ["-v", "info", "-i", join(FILM, "film.mp4"), "-i", REFERENCE, "-lavfi",
        "[0]scale=1280:720[a];[1]scale=1280:720[b];[a][b]ssim", "-f", "null", "-"], { encoding: "utf8" });
      const ssim = Number(r.stderr.match(/All:([\d.]+)/)?.[1]);
      console.log(`SSIM contre le rendu serveur (720p) : ${ssim}`);
      assert.ok(ssim >= 0.97, `SSIM ${ssim}`);
    }
  });

  test("scènes piégées rendues par la fenêtre de l'app : navigation, nouvelle fenêtre et requêtes n'en sortent pas", { timeout: 300_000 }, async () => {
    assert.equal(await demanderRendu(PIEGE), 202);
    const rendu = await attendreRendu(join(DONNEES, "films", PIEGE), 240_000);
    const journalFilm = readFileSync(join(DONNEES, "films", PIEGE, "travail.log"), "utf8");
    const journalApp = readFileSync(join(DONNEES, "journaux/app.log"), "utf8");
    console.log(`scènes piégées : ${rendu.problemes.length ? rendu.problemes.join(" | ").slice(0, 300) : "film rendu, pièges neutralisés"}`);
    // Le moteur web a bien été essayé dans une fenêtre de l'app (une fois pour ref-phase1, une pour ce film).
    assert.ok((journalApp.match(/rendu dans une fenêtre de l'app/g) ?? []).length >= 2, "fenêtre de rendu ouverte pour les scènes piégées");
    // Rien n'a atteint la cible (boucle locale) ni l'extérieur ; aucune évasion signalée.
    assert.deepEqual(recues, []);
    assert.doesNotMatch(journalFilm + JSON.stringify(rendu), /ÉVASION/);
    // La fenêtre de rendu a refusé et noté au moins une navigation ou une requête de scène.
    assert.match(journalApp, /rendu : (navigation|requête|fenêtre) refusée/);
  });

  test("réglages : quatre modes d'IA, « Fonctionne avec Claude Code », clé refusée si mal formée, mode enregistré", { timeout: 60_000 }, async () => {
    const reglages = await attendre(() => pages().find((p) => new URL(p.url()).pathname.endsWith("/pages/reglages.html")), 20_000, "fenêtre des réglages");
    await reglages.waitForSelector("#commande-mcp", { state: "attached" });
    assert.equal(await reglages.locator('input[name="mode"]').count(), 4);
    assert.match(await reglages.textContent("body") ?? "", /Fonctionne avec Claude Code/);
    await reglages.check('input[value="cle"]');
    await reglages.fill("#cle", "pas-une-cle");
    await reglages.click("#poser-cle");
    await reglages.waitForSelector("#message.erreur");
    assert.match(await reglages.textContent("#message") ?? "", /sk-ant/);
    await reglages.check('input[value="cli-client"]');
    await reglages.click("#enregistrer");
    await reglages.waitForSelector("#message.ok", { timeout: 30_000 });
    assert.equal(JSON.parse(readFileSync(join(DONNEES, "reglages.json"), "utf8")).mode, "cli-client");
    // Le studio a redémarré sur son nouveau moteur, même adresse, et répond toujours.
    assert.ok(pages().some((p) => p.url().startsWith("http://127.0.0.1:")));
    assert.equal(await studio.evaluate(() => fetch("/").then((r) => r.status)), 200);
  });
});
