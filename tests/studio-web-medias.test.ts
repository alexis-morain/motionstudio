// Lot 0.5, de bout en bout dans Chrome : studio web servi en fichiers statiques, service (Worker dans ce processus, D1
// simulé) avec les faux ElevenLabs, Gemini et Replicate. Un film importé reçoit sa voix ElevenLabs, trois images
// générées pour sa scène image (une choisie), puis il est rendu dans la page avec une musique originale (Lyria). Coûts
// justes dans le couts.json du projet (OPFS) et dans D1, crédits débités une fois. Sans clé, sans dépense.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerService } from "../service/src/index";
import { crediter, ouvrirCompte, sommeMouvements } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { fauxElevenLabs } from "../service/scripts/faux-elevenlabs";
import { fauxGemini, fetchCompose } from "../service/scripts/faux-gemini";
import { fauxReplicate } from "../service/scripts/faux-replicate";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { coutVoixUsd } from "../src/voix/elevenlabs";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { filmCourt } from "./aides/film-court";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const GEMINI = "http://gemini.faux";
const REPLICATE = "http://replicate.faux";
const ELEVEN = "http://elevenlabs.faux";
const TEXTE_VOIX = "Un atelier ouvert à tous.";
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.serve>;
let adresseService = "";
let session = "";
let navigateur: Browser;
let page: Page;
let zip: Blob;
let db: ReturnType<typeof d1Simule>;
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-medias-"));

beforeAll(async () => {
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  db = d1Simule();
  const env: Env = {
    DB: db, ENV: "local", STUDIO_ORIGINES: STUDIO, CREDITS_OFFERTS: "0", MEDIAS: r2Memoire(),
    GEMINI_API_KEY: "cle-gemini-du-service", GEMINI_URL: GEMINI, REPLICATE_API_TOKEN: "r8_jeton-du-service", REPLICATE_URL: REPLICATE,
    ELEVENLABS_API_KEY: "sk-eleven-du-service", ELEVENLABS_URL: ELEVEN,
  };
  const worker = creerService(fetchCompose({ [GEMINI]: fauxGemini().fetch, [REPLICATE]: fauxReplicate({ base: REPLICATE }).fetch, [ELEVEN]: fauxElevenLabs().fetch }));
  service = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => worker.fetch(req, env) });
  adresseService = `http://127.0.0.1:${service.port}`;
  const post = (c: string, corps: unknown) => fetch(`${adresseService}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  await post("/v1/connexion", { email: "medias@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  session = (await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string }).session;
  await crediter(db, "medias@exemple.fr", 20, "depart");
  // Le projet : le film court, une voix ElevenLabs à synthétiser, une scène image à illustrer.
  const d = filmCourt(join(dossier, "film-medias"));
  mkdirSync(join(d, "images"), { recursive: true });
  Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x777777:s=640x360", "-frames:v", "1", join(d, "images/depart.png")]);
  const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
  sb.voixOff = { moteur: "elevenlabs", voix: "faux-thomas-01" };
  sb.scenes[0].voix = { texte: TEXTE_VOIX };
  sb.scenes.splice(1, 0, { type: "image", duree: 3, image: "images/depart.png", titre: "L'atelier", legende: "Des machines partagées" });
  writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
  zip = await exporterProjet(stockageDisque(dossier), "film-medias");
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" })).newPage();
}, 240_000);

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  vite?.kill();
  service?.stop(true);
  await borne(navigateur?.close(), 15_000);
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 30_000);

const lireTexte = (chemin: string) => page.evaluate(async (c) => { const r = await fetch(c); return r.ok ? r.text() : null; }, chemin);
const bandeau = async (texte: string, ms: number) => {
  await page.waitForSelector(`.bandeau:has-text("${texte}")`, { timeout: ms });
  await page.click(".bandeau button:has-text('Fermer')").catch(() => {});
};

describe("studio web : voix, images et musique générées par le service", () => {
  test("voix ElevenLabs, 3 images (une choisie), musique originale au rendu ; coûts justes dans couts.json et D1", async () => {
    const erreurs: string[] = [];
    const dialogues: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    page.on("dialog", (d) => { dialogues.push(d.message()); void d.accept(); });
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    await page.evaluate(({ service, session }) => (globalThis as unknown as { msWeb: { poserReglageSauvegarde: (r: unknown) => void } }).msWeb.poserReglageSauvegarde({ service, session }),
      { service: adresseService, session });
    await page.setInputFiles('input[type=file][accept*=zip]', { name: "film-medias.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) });
    await page.waitForURL(/#\/film-medias$/, { timeout: 15_000 });
    await page.waitForSelector(".actions-studio", { timeout: 30_000 });

    // 1. Voix ElevenLabs par le service.
    await page.click("[role=tab]:has-text('Audio')");
    await page.waitForSelector("option[value='elevenlabs:faux-thomas-01']", { state: "attached", timeout: 15_000 });
    await page.click("button:has-text('Générer les voix')");
    await page.waitForSelector(".bandeau:has-text('Voix générées')", { timeout: 60_000 });
    await page.click(".bandeau button:has-text('Fermer')").catch(() => {});

    // 2. Images de la scène image : 3 candidats, le deuxième choisi.
    await page.click("[role=tab]:has-text('Scène')");
    await page.locator(".bloc-scene button.bloc-corps").nth(1).click();
    await page.click("button:has-text('Générer 3 images')");
    await bandeau("Génération lancée", 60_000);
    await page.waitForSelector(".candidats button", { timeout: 15_000 });
    expect(await page.locator(".candidats button").count()).toBe(3);
    await page.locator(".candidats button").nth(1).click();
    await bandeau("Candidat choisi", 15_000);
    const sb = JSON.parse((await lireTexte("/media/film-medias/storyboard.json"))!);
    expect(sb.scenes[1].image).toMatch(/^images\/generees\/[0-9a-f]{12}-2\.jpg$/);

    // 3. Rendu dans la page avec la musique originale (coût annoncé et accepté).
    await page.click(".actions-studio button.principal");
    await page.click("[role=radio]:has-text('Musique originale')");
    await page.click("button:has-text('Rendre le MP4')");
    await bandeau("Film rendu dans la page et enregistré.", 180_000);
    expect(dialogues.some((m) => m.includes("musique originale (Lyria) coûte 1 unité du service"))).toBe(true);
    // Finitions web : voix et images annoncées en crédits avant l'appel, aucune somme d'argent.
    expect(dialogues.some((m) => /^Synthétiser les voix ElevenLabs manquantes : \d+ unités? du service\. Continuer \?$/.test(m))).toBe(true);
    expect(dialogues.some((m) => m === "Générer 3 images coûte 1 unité du service. Continuer ?")).toBe(true);
    expect(dialogues.some((m) => /[$€]/.test(m))).toBe(false);
    const apres = JSON.parse((await lireTexte("/media/film-medias/storyboard.json"))!);
    expect(apres.musique).toMatchObject({ credit: "Musique générée par Lyria (Google)" });
    expect(apres.musique.chemin).toMatch(/^musique\/[0-9a-f]{12}-\d+\.wav$/);

    // Coûts du projet (OPFS) et du service (D1).
    const couts = JSON.parse((await lireTexte("/media/film-medias/couts.json"))!) as { postes: { poste: string; fournisseur: string; cout: number; devise: string }[] };
    expect(couts.postes.map((l) => [l.poste, l.fournisseur, Math.round(l.cout * 1e6) / 1e6, l.devise])).toEqual([
      ["voix", "service:eleven_multilingual_v2", coutVoixUsd(TEXTE_VOIX), "USD"],
      ["images", "service:gemini-nano-banana-3", Math.round(0.1008 * 0.92 * 1e6) / 1e6, "EUR"],
      ["musique", "service:lyria-3-clip-preview", 0.04, "USD"],
    ]);
    const appels = db.sqlite.query("SELECT route, etat, credits, cout_usd FROM appels ORDER BY rowid").all();
    expect(appels).toEqual([
      { route: "voix", etat: "fait", credits: 1, cout_usd: coutVoixUsd(TEXTE_VOIX) },
      { route: "images", etat: "fait", credits: 1, cout_usd: 0.1008 },
      { route: "musique", etat: "fait", credits: 1, cout_usd: 0.04 },
    ]);
    const compte = await ouvrirCompte(db, "medias@exemple.fr");
    expect(compte.solde).toBe(17);
    expect(await sommeMouvements(db, compte.id)).toBe(17);
    // Le film rendu a une piste son (voix et musique mêlées dans la page).
    const mp4 = join(dossier, "rendu.mp4");
    const b64 = await page.evaluate(async () => {
      const o = new Uint8Array(await (await fetch("/media/film-medias/film.mp4")).arrayBuffer());
      let s = "";
      for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
      return btoa(s);
    });
    writeFileSync(mp4, Buffer.from(b64, "base64"));
    const flux = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", mp4]).stdout.toString();
    expect(flux).toContain("audio");
    expect(erreurs).toEqual([]);
  }, 400_000);
});
