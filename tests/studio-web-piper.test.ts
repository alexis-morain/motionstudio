// Lot 0.6, de bout en bout dans Chrome : la voix gratuite Piper du studio web. Un film français puis un film anglais dans
// la MÊME page (changement de langue sans recharger : l'ancienne bibliothèque gardait le premier modèle chargé), voix
// synthétisées dans la page à partir des modèles servis par nous (aucune requête vers un CDN), sous-titres calés,
// films rendus par le moteur web dans la page. whisper-cli écoute chaque voix : mots justes mesurés et notés.
// Les films rendus restent dans films/piper-fr et films/piper-en (hors git) ; mesures dans films/piper-mesures.json.
// Prérequis : modeles-voix/ (voir docs/sessions/lot-0-6-piper.md), films/piper-fr et films/piper-en. Environ 5 min.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { ecouterVoix } from "../src/voix/mots";
import { dureeWav } from "../src/son/wav";
import type { Film } from "../src/film/schema";
import { MODELES_PIPER } from "../src/voix/piper-modeles";

const RACINE = join(import.meta.dir, "..");
const FILMS = join(RACINE, "films");
const PRETS = existsSync(join(RACINE, "modeles-voix/fr_FR-siwis-medium.onnx")) && existsSync(join(FILMS, "piper-fr/storyboard.json")) && existsSync(join(FILMS, "piper-en/storyboard.json"));
const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
let vite: ReturnType<typeof servirStudioWeb>;
let contexte: BrowserContext;
let page: Page;
const zips: Record<string, Blob> = {};
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-piper-"));
const requetesHorsStudio: string[] = [];

beforeAll(async () => {
  if (!PRETS) return;
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  for (const nom of ["piper-fr", "piper-en"]) zips[nom] = await exporterProjet(stockageStore(), nom);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  // Profil persistant (hors git) : le modèle whisper de 466 Mo ne tient pas dans le quota d'un contexte jetable
  // (« Failed to execute 'put' on 'Cache' »), et n'est ainsi téléchargé qu'une fois. Les projets (OPFS) sont vidés au début du test.
  contexte = await chromium.launchPersistentContext(join(FILMS, ".profil-piper"), { channel: "chrome", headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist"],
    viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: "fr-FR" });
  page = contexte.pages()[0] ?? await contexte.newPage();
  page.on("request", (r) => { const u = new URL(r.url()); if (!/^(127\.0\.0\.1|localhost)$/.test(u.hostname) && !["data:", "blob:"].includes(u.protocol)) requetesHorsStudio.push(r.url()); });
}, 240_000);

function stockageStore() { return stockageDisque(FILMS); }

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  vite?.kill();
  await borne(contexte?.close(), 15_000);
  rmSync(dossier, { recursive: true, force: true });
}, 30_000);

const lireFichier = (chemin: string) => page.evaluate(async (c) => {
  const r = await fetch(c);
  if (!r.ok) return null;
  const o = new Uint8Array(await r.arrayBuffer());
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}, chemin).then((x) => (x === null ? null : new Uint8Array(Buffer.from(x, "base64"))));

// Mots comparables (comme essais/version-web/voix/mesurer.ts) : minuscules, ponctuation retirée.
const mots = (t: string) => t.toLowerCase().replace(/(\p{L})\.(\p{L})/gu, "$1 point $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function lcs(a: string[], b: string[]): number {
  const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = a[i - 1] === b[j - 1] ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]);
  return m[a.length][b.length];
}

const mesures: Record<string, unknown> = {};

async function importerEtGenerer(nom: string, langue: "fr" | "en") {
  await page.goto(`${STUDIO}/#/`);
  await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
  await page.setInputFiles("input[type=file][accept*=zip]", { name: `${nom}.zip`, mimeType: "application/zip", buffer: Buffer.from(await zips[nom].arrayBuffer()) });
  await page.waitForURL(new RegExp(`#/${nom}$`), { timeout: 30_000 });
  await page.waitForSelector(".actions-studio", { timeout: 30_000 });
  await page.click("[role=tab]:has-text('Audio')");
  const choisie = await page.locator("select:has(option[value='gratuite:defaut'])").inputValue();
  expect(choisie).toBe("gratuite:defaut");
  // Film importé dont le storyboard est ajusté à l'ouverture : « Enregistre d'abord » tant qu'il n'est pas enregistré.
  if (!(await page.locator("button:has-text('Générer les voix')").isEnabled())) { await page.click(".actions-studio button:has-text('Enregistrer')"); await page.waitForSelector(".etat-enregistre", { timeout: 15_000 }); }
  const t0 = Date.now();
  await page.click("button:has-text('Générer les voix')");
  await page.waitForSelector("text=Voix générées, sous-titres calés.", { timeout: 300_000 });
  const secondesSynthese = (Date.now() - t0) / 1000;
  const sb = await page.evaluate(async (n) => (await (await fetch(`/api/films/${n}`)).json()).storyboard, nom) as Film;
  const sortie = join(FILMS, nom);
  mkdirSync(join(sortie, "voix"), { recursive: true });
  const parVoix: { texte: string; mots: number; duree: number; justes: number; total: number; entendu: string }[] = [];
  for (const sc of sb.scenes) {
    if (!sc.voix?.texte) continue;
    expect(sc.voix.fichier).toMatch(/^voix\/[0-9a-f]{12}\.wav$/);
    expect(sc.voix.mots?.length).toBeGreaterThan(2); // sous-titres calés : mots datés par l'oreille (whisper dans la page)
    const wav = (await lireFichier(`/media/${nom}/${sc.voix.fichier}`))!;
    writeFileSync(join(sortie, sc.voix.fichier), wav);
    const duree = dureeWav(wav)!;
    expect(duree).toBeGreaterThan(1);
    // whisper-cli écoute la voix : mots du texte retrouvés dans l'ordre.
    const entendu = ecouterVoix(join(sortie, sc.voix.fichier), join(dossier, `ecoute-${nom}`), langue).map((m) => m.texte).join(" ");
    const ref = mots(sc.voix.texte);
    parVoix.push({ texte: sc.voix.texte, mots: ref.length, duree, justes: lcs(ref, mots(entendu)), total: ref.length, entendu });
  }
  const justes = parVoix.reduce((a, v) => a + v.justes, 0), total = parVoix.reduce((a, v) => a + v.total, 0);
  const debit = parVoix.reduce((a, v) => a + v.mots, 0) / parVoix.reduce((a, v) => a + v.duree, 0);
  mesures[nom] = { langue, secondesSynthese: +secondesSynthese.toFixed(1), voix: parVoix, motsJustes: `${justes}/${total}`, partJustes: +(justes / total).toFixed(2), debitMotsParSeconde: +debit.toFixed(2) };
  return { sb, justes, total };
}

async function rendre(nom: string) {
  await page.click(".actions-studio button.principal");
  await page.click("button:has-text('Rendre le MP4')");
  await page.waitForSelector("text=Film rendu dans la page et enregistré.", { timeout: 300_000 });
  const film = (await lireFichier(`/media/${nom}/film.mp4`))!;
  writeFileSync(join(FILMS, nom, "film.mp4"), film);
  for (const f of ["film.srt", "film.vtt", "CREDITS.txt", "storyboard.json"]) {
    const o = await lireFichier(`/media/${nom}/${f}`);
    if (o) writeFileSync(join(FILMS, nom, f), o);
  }
  return join(FILMS, nom, "film.mp4");
}

describe.skipIf(!PRETS)("studio web : voix gratuite Piper, français puis anglais dans la même page", () => {
  test("synthèse dans la page (modèles servis par nous), sous-titres calés, langue changée sans recharger, films rendus", async () => {
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    // Projets d'un essai précédent (OPFS du profil persistant) : retirés, pour que les films gardent leur nom.
    await page.evaluate(async () => { const racine = await navigator.storage.getDirectory(); for await (const k of (racine as unknown as { keys(): AsyncIterable<string> }).keys()) await racine.removeEntry(k, { recursive: true }); });
    await page.reload();
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    await page.evaluate(() => { (globalThis as unknown as { __marque: number }).__marque = 1; });

    // 1. Français : siwis.
    const fr = await importerEtGenerer("piper-fr", "fr");
    const f1 = await rendre("piper-fr");
    const vFr = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", f1]).stdout.toString());
    expect(vFr.streams.map((s: { codec_type: string }) => s.codec_type)).toEqual(expect.arrayContaining(["video", "audio"]));
    const credits = new TextDecoder().decode((await lireFichier("/media/piper-fr/CREDITS.txt"))!);
    expect(credits).toMatch(/SIWIS/); // CC BY : crédit de la voix dans le film exporté
    const srt = new TextDecoder().decode((await lireFichier("/media/piper-fr/film.srt"))!);
    expect(srt).toContain("00:00:00,");

    // 2. Anglais : john, sans recharger la page (la bibliothèque d'avant plantait ici : « autre voix déjà chargée »).
    const en = await importerEtGenerer("piper-en", "en");
    expect(await page.evaluate(() => (globalThis as unknown as { __marque?: number }).__marque)).toBe(1); // même page, pas de rechargement
    await rendre("piper-en");
    const creditsEn = await lireFichier("/media/piper-en/CREDITS.txt");
    expect(creditsEn === null || !/SIWIS/.test(new TextDecoder().decode(creditsEn))).toBe(true); // john : domaine public, rien à citer

    // Aucun CDN pour Piper : bibliothèque, WASM et modèles sont allés à notre serveur (studio), jamais esm.sh, cdnjs, jsDelivr
    // pour Piper, ni Hugging Face pour les voix. (Le modèle de whisper, lui, vient de Hugging Face : l'oreille de W6, hors lot.)
    mesures.requetesHorsStudio = [...new Set(requetesHorsStudio.map((u) => new URL(u).origin))];
    expect(requetesHorsStudio.filter((u) => /esm\.sh|cdnjs|piper|rhasspy|diffusionstudio|siwis|john-medium/i.test(u))).toEqual([]);
    expect(erreurs).toEqual([]);

    // Intelligibilité (whisper-cli, mots de la phrase retrouvés dans l'ordre) : seuils larges, la mesure est dans le fichier.
    expect(fr.justes / fr.total).toBeGreaterThan(0.5);
    expect(en.justes / en.total).toBeGreaterThan(0.5);
    writeFileSync(join(FILMS, "piper-mesures.json"), JSON.stringify({ modeles: Object.keys(MODELES_PIPER), ...mesures }, null, 2));
    copyFileSync(join(FILMS, "piper-mesures.json"), join(dossier, "piper-mesures.json"));
  }, 900_000);
});
