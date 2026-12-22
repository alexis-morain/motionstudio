// Lot W6, de bout en bout dans Chrome : studio web servi en fichiers statiques, service (Worker dans ce processus, D1
// simulé) avec le faux ElevenLabs. Un film importé reçoit sa voix off ElevenLabs et ses sous-titres calés sur
// l'horodatage des mots, une scène vidéo enregistrée dans la page (onglet du studio filmé, clics notés dans la page
// montrée), convertie par Mediabunny, puis le film est rendu dans la page avec le zoom sur les clics. Sans clé, sans
// dépense, sans serveur de rendu. Environ 60 s.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { fauxElevenLabs } from "../service/scripts/faux-elevenlabs";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { lireZip } from "../src/stockage/zip";
import { preparerFilm } from "../src/film/preparation";
import { FPS, TRANSITION_IMAGES, type Film } from "../src/film/schema";
import { d1Simule } from "./aides/d1-bun";
import { ecouterVoix } from "../src/voix/mots";
import { SCRIPT_CLICS } from "../src/zoom/page-filmee";
import { POLITIQUE_STUDIO } from "../src/web/protocole-rendu";
import { filmCourt } from "./aides/film-court";

// Port tiré libre (comme tests/studio-web.test.ts) : un vite preview resté d'un essai servirait l'ancien studio.
const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const TEXTE_VOIX = "Plus de six cents outils, testés pour vous.";
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.serve>;
let adresseService = "";
let session = "";
let navigateur: Browser;
let page: Page;
let zip: Blob;
const faux = fauxElevenLabs();
const transcriptions: string[] = [];
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-voix-"));

// Page montrée et filmée dans le studio, servie par une autre origine (iframe sandbox) : deux carrés à cliquer (rouge
// puis bleu), un compteur qui bouge pour que l'onglet filmé produise des images en continu, et le script des clics de
// Motion Studio (SCRIPT_CLICS) qui les envoie au studio.
const DEMO = `<!doctype html><meta charset="utf-8"><title>Démo</title>
<style>body{margin:0;background:#fff;font:24px system-ui;height:100vh;overflow:hidden}
#rouge,#bleu{position:absolute;width:240px;height:160px}#rouge{left:200px;top:160px;background:#e00000}#bleu{left:820px;top:380px;background:#0030e0}
#t{position:absolute;left:20px;top:10px;color:#888}</style>
<div id="t">0</div><div id="rouge"></div><div id="bleu"></div>
<script>const t=document.getElementById("t");const f=()=>{t.textContent=String(Math.round(performance.now()));requestAnimationFrame(f)};f();
for(const id of ["rouge","bleu"])document.getElementById(id).addEventListener("click",(e)=>{e.target.style.outline="6px solid #111"});</script>
<script>${SCRIPT_CLICS}</script>`;
let demo: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  construireStudioWeb({ siBesoin: true });
  demo = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response(DEMO, { headers: { "content-type": "text/html; charset=utf-8" } }) });
  vite = servirStudioWeb(PORT);
  const db = d1Simule();
  // Workers AI simulé : la transcription de repli écoute vraiment, avec whisper-cli (pour la face caméra).
  const ai = { run: async (modele: string, entree: unknown) => {
    transcriptions.push(modele);
    const f = join(dossier, `repli-${transcriptions.length}.wav`);
    writeFileSync(f, Buffer.from((entree as { audio: string }).audio, "base64"));
    return { words: ecouterVoix(f, join(dossier, "tmp-repli"), "fr").map((m) => ({ word: m.texte, start: m.debut, end: m.fin })) };
  } };
  const env: Env = { DB: db, ENV: "local", STUDIO_ORIGINES: STUDIO, AI: ai };
  const worker = creerService(faux.fetch);
  service = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => worker.fetch(req, env) });
  adresseService = `http://127.0.0.1:${service.port}`;
  const post = (c: string, corps: unknown) => fetch(`${adresseService}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  await post("/v1/connexion", { email: "voix@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  session = (await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string }).session;
  await crediter(db, "voix@exemple.fr", 10, "depart");
  // Le projet : le film court, voix off ElevenLabs à synthétiser, sous-titres demandés.
  const d = filmCourt(join(dossier, "film-voix"));
  const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
  sb.voixOff = { moteur: "elevenlabs", voix: "faux-thomas-01" };
  sb.sousTitres = true;
  sb.scenes[0].voix = { texte: TEXTE_VOIX };
  writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
  zip = await exporterProjet(stockageDisque(dossier), "film-voix");
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  // Capture de l'onglet acceptée d'office (le choix de l'utilisateur dans un vrai Chrome).
  navigateur = await chromium.launch({ channel: "chrome", args: ["--auto-accept-this-tab-capture", "--enable-gpu", "--ignore-gpu-blocklist"] });
  page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: "fr-FR" })).newPage();
}, 180_000);

// Fermeture bornée : une fois sur deux, la fermeture de Chrome après un téléchargement a dépassé 30 s (8/12).
const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  vite?.kill();
  service?.stop(true);
  demo?.stop(true);
  await borne(navigateur?.close(), 15_000);
  // Dossier du test (80 Mo par passage) : gardé seulement avec MS_GARDER=1, pour regarder les images.
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 30_000);

// Fichier lu dans la page (OPFS par le service worker), rendu en base64 : un tableau de nombres de plusieurs millions
// d'éléments (un film de 10 Mo) faisait tomber la page (« Execution context was destroyed »).
const lireFichier = (chemin: string, p: Page = page) => p.evaluate(async (c) => {
  const r = await fetch(c);
  if (!r.ok) return null;
  const o = new Uint8Array(await r.arrayBuffer());
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}, chemin).then((x) => (x === null ? null : new Uint8Array(Buffer.from(x, "base64"))));

// Part des pixels rouges d'une image du film (réduite à 192 × 108).
function partRouge(mp4: string, image: number): number {
  const p = Bun.spawnSync(["ffmpeg", "-v", "error", "-i", mp4, "-vf", `select='eq(n\\,${image})',scale=192:108`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const o = new Uint8Array(p.stdout);
  let n = 0;
  for (let i = 0; i < o.length; i += 3) if (o[i] > 170 && o[i + 1] < 90 && o[i + 2] < 90) n++;
  return n / (o.length / 3);
}

describe("studio web : voix, sous-titres, écran enregistré dans la page", () => {
  test("voix ElevenLabs (faux), sous-titres calés, scène vidéo enregistrée avec ses clics, rendu dans la page avec zoom", async () => {
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    // Voix ElevenLabs payantes : coût en crédits annoncé avant la synthèse (finitions web), accepté ici.
    const dialogues: string[] = [];
    page.on("dialog", (d) => { dialogues.push(d.message()); void d.accept(); });
    // CSP de base de la page du studio (retour du checker) : sans encadrement, <base> ni formulaire vers ailleurs.
    expect((await fetch(`${STUDIO}/`)).headers.get("content-security-policy")).toBe(POLITIQUE_STUDIO);
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    await page.evaluate(({ service, session }) => (globalThis as unknown as { msWeb: { poserReglageSauvegarde: (r: unknown) => void } }).msWeb.poserReglageSauvegarde({ service, session }),
      { service: adresseService, session });
    await page.setInputFiles('input[type=file][accept*=zip]', { name: "film-voix.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) });
    await page.waitForURL(/#\/film-voix$/, { timeout: 15_000 });
    await page.waitForSelector(".actions-studio", { timeout: 30_000 });

    // 1. Voix off : la liste vient du service, la synthèse aussi (faux ElevenLabs), sous-titres calés sur ses temps.
    await page.click("[role=tab]:has-text('Audio')");
    await page.waitForSelector("option[value='elevenlabs:faux-thomas-01']", { state: "attached", timeout: 15_000 });
    expect(await page.locator("option[value='gratuite:defaut']").evaluate((o) => [(o as HTMLOptionElement).disabled, o.textContent])).toEqual([false, "Voix gratuite"]); // voix gratuite choisie (Piper, lot 0.6)
    await page.click("button:has-text('Générer les voix')");
    await page.waitForSelector("text=Voix générées, sous-titres calés.", { timeout: 60_000 });
    expect(dialogues).toEqual([expect.stringMatching(/^Synthétiser les voix ElevenLabs manquantes : \d+ unités? du service\. Continuer \?$/)]);
    const sb1 = await page.evaluate(async () => (await (await fetch("/api/films/film-voix")).json()).storyboard) as Film;
    const v = sb1.scenes[0].voix!;
    expect(v.fichier).toMatch(/^voix\/[0-9a-f]{12}\.wav$/);
    expect(v.mots!.map((m) => m.texte).join(" ")).toBe(TEXTE_VOIX);
    expect(v.duree).toBeGreaterThan(2);
    expect(faux.recues.filter((r) => r.methode === "POST")).toHaveLength(1);
    expect(faux.recues.every((r) => r.cle === "local-sans-cle")).toBe(true); // la clé reste dans le service

    // 2. Écran : la page de démonstration montrée dans le studio, filmée, deux clics notés.
    await page.click("[role=tab]:has-text('Médias')");
    // Adresse relative ou du studio lui-même : refusée.
    for (const refusee of ["/essai-demo/", `${STUDIO}/#/film-voix`]) {
      await page.fill("input[aria-label='Adresse de la page à filmer']", refusee);
      expect(await page.locator("button:has-text('Montrer la page')").isEnabled()).toBe(false);
    }
    await page.fill("input[aria-label='Adresse de la page à filmer']", `http://127.0.0.1:${demo.port}/`);
    await page.click("button:has-text('Montrer la page')");
    expect(await page.locator(".zone-demo iframe").getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    const cadre = page.frameLocator(".zone-demo iframe");
    await cadre.locator("#rouge").waitFor({ timeout: 10_000 });
    await page.click("button:has-text('Démarrer l’enregistrement')");
    await page.waitForSelector(".voile-enregistrement button:has-text('Arrêter')", { timeout: 10_000 });
    // Bornes des clics vues du test : l'enregistrement a commencé avant t0, le clic tombe après `avant` (sous charge, le
    // clic de Playwright peut rendre la main plus d'une seconde après l'événement : pas de borne haute serrée).
    const t0 = Date.now();
    await page.waitForTimeout(1500);
    const avantRouge = (Date.now() - t0) / 1000;
    await cadre.locator("#rouge").click();
    const apresRouge = (Date.now() - t0) / 1000;
    await page.waitForTimeout(3000);
    const avantBleu = (Date.now() - t0) / 1000;
    await cadre.locator("#bleu").click();
    await page.waitForTimeout(2500);
    await page.click(".voile-enregistrement button:has-text('Arrêter')");
    await page.waitForSelector("text=/Vidéo enregistrée : 2 clics notés/", { timeout: 60_000 });
    const det = await page.evaluate(async () => (await (await fetch("/api/films/film-voix")).json()) as { videos: string[] });
    expect(det.videos).toHaveLength(1);
    const video = det.videos[0];
    const journal = JSON.parse(new TextDecoder().decode((await lireFichier(`/media/film-voix/${video.replace(".mp4", ".clics.json")}`))!));
    expect(journal.clics).toHaveLength(2);
    expect(journal.clics[0].t).toBeGreaterThanOrEqual(avantRouge);
    expect(journal.clics[1].t - journal.clics[0].t).toBeGreaterThanOrEqual(avantBleu - apresRouge - 0.05);
    // Le clic rouge tombe sur le carré rouge, dans le repère de la vidéo.
    const vMp4 = join(dossier, "video.mp4");
    writeFileSync(vMp4, (await lireFichier(`/media/film-voix/${video}`))!);
    const sonde = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,r_frame_rate", "-of", "json", vMp4]).stdout.toString()).streams[0];
    expect(sonde).toMatchObject({ codec_name: "h264", r_frame_rate: "30/1" });
    expect(sonde.width % 2).toBe(0);
    expect(journal).toMatchObject({ largeur: sonde.width, hauteur: sonde.height });
    const kx = sonde.width / 1440;
    expect(journal.clics[0].x / kx).toBeGreaterThan(200);
    expect(journal.clics[0].x / kx).toBeLessThan(440);
    // Images clés toutes les 0,5 s (15 images), comme les vidéos du Mac.
    const cles = Bun.spawnSync(["ffprobe", "-v", "error", "-skip_frame", "nokey", "-select_streams", "v:0", "-show_entries", "frame=pts_time", "-of", "csv=p=0", vMp4]).stdout.toString().trim().split("\n").map(Number);
    expect(cles.length).toBeGreaterThan(10);
    for (let i = 1; i < cles.length; i++) expect(cles[i] - cles[i - 1]).toBeLessThanOrEqual(0.51);

    // 3. Scène vidéo ajoutée, enregistrée, film rendu dans la page.
    await page.click("button:has-text('Ajouter au film')");
    await page.click(".actions-studio button:has-text('Enregistrer')");
    await page.waitForSelector(".etat-enregistre", { timeout: 10_000 });
    await page.click(".actions-studio button.principal");
    await page.click("button:has-text('Rendre le MP4')");
    await page.waitForSelector("text=Film rendu dans la page et enregistré.", { timeout: 180_000 });
    const film = join(dossier, "film.mp4");
    writeFileSync(film, (await lireFichier("/media/film-voix/film.mp4"))!);
    const flux = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "json", film]).stdout.toString()).streams.map((s: { codec_type: string }) => s.codec_type);
    expect(flux).toEqual(expect.arrayContaining(["video", "audio"]));
    const srt = new TextDecoder().decode((await lireFichier("/media/film-voix/film.srt"))!);
    expect(srt).toContain("00:00:00,");
    expect(srt.replace(/\s+/g, " ")).toContain("Plus de six cents");
    expect(new TextDecoder().decode((await lireFichier("/media/film-voix/film.vtt"))!)).toMatch(/^WEBVTT/);

    // Zoom sur le clic rouge : le carré rouge prend nettement plus de place qu'au début de la scène vidéo.
    const final = preparerFilm(JSON.parse(new TextDecoder().decode((await lireFichier("/media/film-voix/storyboard.json"))!))).film;
    const iv = final.scenes.findIndex((s) => s.type === "video");
    const debut = final.scenes.slice(0, iv).reduce((n, s) => n + Math.round(s.duree * FPS) - TRANSITION_IMAGES, 0);
    const avant = partRouge(film, debut + TRANSITION_IMAGES + 2);
    const pendant = partRouge(film, debut + Math.round((journal.clics[0].t + 0.3) * FPS));
    console.log(`zoom sur le clic : part du rouge ${(avant * 100).toFixed(2)} % au début de la scène, ${(pendant * 100).toFixed(2)} % au clic`);
    expect(avant).toBeGreaterThan(0.002);
    expect(pendant).toBeGreaterThan(avant * 1.8);
    expect(erreurs).toEqual([]);
    // Images gardées pour la vérification à l'œil (planche du test).
    for (const [nom, n] of [["avant", debut + TRANSITION_IMAGES + 2], ["pendant", debut + Math.round((journal.clics[0].t + 0.3) * FPS)], ["voix", 20]] as const) {
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-i", film, "-vf", `select='eq(n\\,${n})',scale=960:-2`, "-frames:v", "1", join(dossier, `image-${nom}.jpg`)]);
    }
    console.log(`images : ${dossier}`);
    // Export : le projet garde voix, sous-titres, vidéo et clics.
    const [telechargement] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Exporter le projet')")]);
    const chemins = (await lireZip(new Blob([readFileSync((await telechargement.path())!)]))).map((e) => e.chemin);
    expect(chemins).toEqual(expect.arrayContaining([v.fichier, v.fichier.replace(".wav", ".mots.json"), video, video.replace(".mp4", ".clics.json"), "film.srt", "film.vtt"]));
  }, 300_000);

  test("face caméra importée : silences, transcription de repli (WebGPU absent), montage sans ffmpeg, scène posée et rendue", async () => {
    // Prise : deux phrases de Thomas, 2 s de silence après chacune, image de test qui bouge.
    const sh = (a: string[]) => { const p = Bun.spawnSync(a); if (p.exitCode !== 0) throw new Error(p.stderr.toString().slice(0, 300)); };
    sh(["say", "-v", "Thomas", "-o", join(dossier, "a.aiff"), "Bonjour, voici notre nouvel outil."]);
    sh(["say", "-v", "Thomas", "-o", join(dossier, "b.aiff"), "Il fait gagner beaucoup de temps."]);
    const src = join(dossier, "prise.mp4");
    sh(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25",
      "-i", join(dossier, "a.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
      "-i", join(dossier, "b.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
      "-filter_complex", "[1:a]aresample=22050,aformat=channel_layouts=mono[a];[3:a]aresample=22050,aformat=channel_layouts=mono[b];[a][2:a][b][4:a]concat=n=4:v=0:a=1[s]",
      "-map", "0:v", "-map", "[s]", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", src]);
    const dureeSource = Number(new TextDecoder().decode(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]).stdout));
    // Une page sans WebGPU : whisper du navigateur se dit indisponible, le repli du service prend la main.
    const p2 = await page.context().newPage();
    await p2.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }));
    const erreurs: string[] = [];
    p2.on("pageerror", (e) => erreurs.push(String(e)));
    if (process.env.MS_TRACE) p2.on("framenavigated", (f) => console.log(`navigation ${f === p2.mainFrame() ? "page" : "cadre"} : ${f.url()} (${new Date().toISOString().slice(11, 23)})`));
    if (process.env.MS_TRACE) p2.on("console", (m) => console.log(`console : ${m.text().slice(0, 200)}`));
    await p2.goto(`${STUDIO}/#/film-voix`);
    await p2.waitForSelector(".actions-studio", { timeout: 30_000 });
    await p2.click("[role=tab]:has-text('Médias')");
    await p2.setInputFiles("label:has-text('Importer une prise') input[type=file]", src);
    await p2.waitForSelector("text=Prise montée et posée avant la fin.", { timeout: 120_000 });
    expect(transcriptions).toEqual(["@cf/openai/whisper-large-v3-turbo"]);
    const prise = JSON.parse(new TextDecoder().decode((await lireFichier("/media/film-voix/facecam/prise.json", p2))!));
    const carte = JSON.parse(new TextDecoder().decode((await lireFichier("/media/film-voix/facecam/carte.json", p2))!));
    expect(prise.silences.length).toBeGreaterThanOrEqual(2);
    expect(prise.mots.map((m: { texte: string }) => m.texte).join(" ")).toMatch(/Bonjour.*outil.*temps/);
    expect(carte.carte.duree).toBeLessThan(dureeSource - 2.5);
    const monte = join(dossier, "prise-montee.mp4");
    writeFileSync(monte, (await lireFichier("/media/film-voix/facecam/prise-montee.mp4", p2))!);
    const s = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration", "-of", "json", monte]).stdout.toString());
    expect(s.streams.map((x: { codec_type: string; codec_name: string }) => `${x.codec_type}:${x.codec_name}`).sort()).toEqual(["audio:aac", "video:h264"]);
    expect(s.streams.find((x: { codec_type: string }) => x.codec_type === "video")).toMatchObject({ width: 640, height: 360 });
    expect(Math.abs(Number(s.format.duration) - carte.carte.duree)).toBeLessThan(0.15);
    const sb = (await p2.evaluate(async () => (await (await fetch("/api/films/film-voix")).json()).storyboard)) as Film;
    expect(sb.scenes.map((x) => x.type).slice(-2)).toEqual(["facecam", "fin"]);
    await p2.click(".actions-studio button.principal");
    await p2.click("button:has-text('Rendre le MP4')");
    await p2.waitForSelector("text=Film rendu dans la page et enregistré.", { timeout: 180_000 });
    const film = join(dossier, "film-facecam.mp4");
    writeFileSync(film, (await lireFichier("/media/film-voix/film.mp4", p2))!);
    const final = preparerFilm(sb).film;
    const i = final.scenes.findIndex((x) => x.type === "facecam");
    const debut = final.scenes.slice(0, i).reduce((n, x) => n + Math.round(x.duree * FPS) - TRANSITION_IMAGES, 0);
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-i", film, "-vf", `select='eq(n\\,${debut + 40})',scale=960:-2`, "-frames:v", "1", join(dossier, "image-facecam.jpg")]);
    const srt = new TextDecoder().decode((await lireFichier("/media/film-voix/film.srt", p2))!);
    expect(srt).toMatch(/Bonjour/);
    expect(erreurs).toEqual([]);
    await p2.close();
  }, 300_000);
});
