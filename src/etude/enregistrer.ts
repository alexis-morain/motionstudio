// Enregistrements pour la scène « video » : visite automatique d'un site (Playwright filme la page qu'il parcourt)
// ou enregistrement de l'écran du Mac (screencapture). Sortie : <dossier>/videos/<nom>.mp4 en H.264, 1440 px de large.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { chromium } from "playwright";
import { parcourirPage } from "./visite-commune";
import { dureeVideo } from "../reference/coupes";
import { creerJournalClics } from "../zoom/clics-visite";
import { lireClicsEcran } from "../zoom/clics-ecran";
import { programme, RACINE } from "../chemins";
import { lancerChromium } from "./navigateur";

function versMp4(source: string, sortie: string) {
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", source, "-vf", "scale=1440:-2,fps=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-g", "15", "-an", sortie]);
  if (r.exitCode !== 0) throw new Error(`conversion vidéo impossible : ${r.stderr.toString().slice(0, 300)}`);
}

// Visite : la page défile en douceur de haut en bas, avec des pauses, pendant `secondes`.
export async function visiter(url: string, dossier: string, secondes = 12, nom = "visite"): Promise<string> {
  const brut = join(dossier, "videos", ".brut");
  mkdirSync(brut, { recursive: true });
  const navigateur = await lancerChromium();
  const journal = creerJournalClics(1440, 900);
  try {
    const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: brut, size: { width: 1440, height: 900 } }, locale: "fr-FR" });
    const page = await contexte.newPage();
    // Points d'intérêt (lot 4.1) : la souris se pose sur un bouton à deux pauses ; la scène vidéo y zoomera.
    journal.demarrer();
    await page.goto(url, { waitUntil: "load", timeout: 45_000 });
    await parcourirPage(page, secondes, (x, y) => journal.noter(x, y));
    journal.terminer();
    await contexte.close();
  } finally {
    await navigateur.close();
  }
  const webm = readdirSync(brut).find((f) => f.endsWith(".webm"));
  if (!webm) throw new Error("aucune vidéo enregistrée");
  const sortie = join(dossier, "videos", `${nom}.mp4`);
  versMp4(join(brut, webm), sortie);
  rmSync(brut, { recursive: true, force: true });
  // Dates des clics recalées sur la vidéo (le chargement de la page n'est pas filmé).
  journal.ecrire(join(dossier, "videos", `${nom}.clics.json`), dureeVideo(sortie));
  return `videos/${nom}.mp4`;
}

// Écran du Mac : screencapture -v (demande l'autorisation « Enregistrement de l'écran » au premier usage).
// Les clics sont journalisés pendant l'enregistrement par outils/clics (permission Accessibilité), s'il est construit.
const OUTIL_CLICS = join(RACINE, "outils/clics/bin/clics");
export function enregistrerEcran(dossier: string, secondes = 15, nom = `ecran-${Date.now()}`): string {
  mkdirSync(join(dossier, "videos"), { recursive: true });
  const mov = join(dossier, "videos", `${nom}.mov`);
  const jsonl = join(dossier, "videos", `.${nom}.clics.jsonl`);
  const debutOutil = performance.now();
  const outil = existsSync(OUTIL_CLICS) ? Bun.spawn([OUTIL_CLICS, "--sortie", jsonl], { stderr: "ignore" }) : null;
  const decalage = (performance.now() - debutOutil) / 1000;
  const r = Bun.spawnSync(["screencapture", "-v", "-V", String(secondes), "-x", "-C", mov]);
  outil?.kill("SIGTERM");
  if (r.exitCode !== 0) throw new Error(`screencapture a échoué (autorisation « Enregistrement de l'écran » ?) : ${r.stderr.toString().slice(0, 200)}`);
  return terminerEnregistrementEcran(dossier, nom, mov, jsonl, decalage);
}

// Fin commune des enregistrements d'écran (Mac, Windows) : vidéo convertie en MP4 H.264 (images clés serrées), journal
// des clics (format de outils/clics) converti en videos/<nom>.clics.json, fichiers de travail supprimés.
export function terminerEnregistrementEcran(dossier: string, nom: string, source: string, jsonl: string, decalage: number): string {
  const sortie = join(dossier, "videos", `${nom}.mp4`);
  versMp4(source, sortie);
  rmSync(source, { force: true });
  if (existsSync(jsonl)) {
    try {
      const sonde = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", sortie]).stdout.toString().trim().split(",").map(Number);
      const j = lireClicsEcran(readFileSync(jsonl, "utf8"), { enregistrement: { largeur: sonde[0], hauteur: sonde[1] }, decalage });
      writeFileSync(join(dossier, "videos", `${nom}.clics.json`), JSON.stringify(j, null, 2));
    } catch { /* journal illisible : la vidéo reste, sans zoom */ }
    rmSync(jsonl, { force: true });
  }
  return `videos/${nom}.mp4`;
}

// Écran sous Windows (lot 0.6) : l'app de bureau filme (desktopCapturer et MediaRecorder dans une fenêtre cachée) et
// journalise les clics (uiohook-napi) ; le moteur le lui demande par le pont (MS_BUREAU, jeton MS_BUREAU_JETON), attend la
// fin de l'enregistrement, puis fait comme sur le Mac : MP4 et zoom sur les clics. Les temps du journal partent du
// début réel de l'enregistrement : pas de décalage.
export async function enregistrerEcranParApp(dossier: string, secondes = 15, nom = `ecran-${Date.now()}`, env: Record<string, string | undefined> = process.env, f: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  if (!env.MS_BUREAU) throw new Error("enregistrement de l'écran sous Windows : seulement dans l'app de bureau MotionStudio");
  mkdirSync(join(dossier, "videos"), { recursive: true });
  const r = await f(`${env.MS_BUREAU}/ecran`, {
    method: "POST", headers: { "content-type": "application/json", "x-ms-bureau": env.MS_BUREAU_JETON ?? "" },
    body: JSON.stringify({ film: basename(dossier), nom, secondes: Math.round(secondes) }),
  });
  const corps = await r.json().catch(() => ({})) as { video?: string; clics?: string | null; erreur?: string };
  if (!r.ok || !corps.video) throw new Error(`enregistrement de l'écran impossible : ${corps.erreur ?? `l'app a répondu ${r.status}`}`);
  return terminerEnregistrementEcran(dossier, nom, corps.video, corps.clics ?? "", 0);
}

// Fichier vidéo apporté (glissé dans le studio) : converti et rangé.
export function importerVideo(source: string, dossier: string, nom: string): string {
  mkdirSync(join(dossier, "videos"), { recursive: true });
  const sortie = join(dossier, "videos", `${nom}.mp4`);
  const temp = `${sortie}.import`;
  renameSync(source, temp);
  versMp4(temp, sortie);
  rmSync(temp, { force: true });
  return `videos/${nom}.mp4`;
}
