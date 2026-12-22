// Vidéo de référence : fichier local ou lien (yt-dlp), rangée dans reference/ du film en MP4 de 720p au plus.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { programme } from "../chemins";

export const estLien = (s: string) => /^https?:\/\//i.test(s.trim());

export function ytDlpInstalle(): boolean {
  try { return Bun.spawnSync([programme("yt-dlp"), "--version"], { stdout: "pipe", stderr: "pipe" }).exitCode === 0; }
  catch { return false; }
}

// Pure : arguments yt-dlp (720p au plus, MP4).
export function argsYtDlp(lien: string, sortie: string): string[] {
  return ["-f", "bv*[height<=720]+ba/b[height<=720]/b", "--merge-output-format", "mp4", "--no-playlist",
    "--no-progress", "-o", sortie, lien];
}

// Pure : arguments ffmpeg pour ramener un fichier à 720p au plus, en MP4 H.264.
export function argsReduction(entree: string, sortie: string): string[] {
  return ["-y", "-v", "error", "-i", entree, "-vf", "scale=-2:'min(720,ih)'", "-c:v", "libx264", "-preset", "veryfast",
    "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", sortie];
}

// Rend le chemin de `reference/reference.mp4` dans le dossier du film.
export function preparerReference(source: string, dossierFilm: string): string {
  const dossier = join(dossierFilm, "reference");
  mkdirSync(dossier, { recursive: true });
  const cible = join(dossier, "reference.mp4");
  let local: string;
  if (estLien(source)) {
    if (!ytDlpInstalle()) throw new Error("yt-dlp n'est pas installé : brew install yt-dlp, ou donne un fichier local.");
    const brut = join(dossier, "telechargement.%(ext)s");
    const r = Bun.spawnSync([programme("yt-dlp"), ...argsYtDlp(source.trim(), brut)], { stdout: "pipe", stderr: "pipe" });
    if (r.exitCode !== 0) throw new Error(`yt-dlp a échoué : ${r.stderr.toString().slice(-400)}`);
    const f = readdirSync(dossier).find((n) => n.startsWith("telechargement."));
    if (!f) throw new Error("yt-dlp n'a produit aucun fichier.");
    local = join(dossier, f);
  } else {
    local = resolve(source);
    if (!existsSync(local)) throw new Error(`fichier introuvable : ${local}`);
  }
  const h = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height,codec_name",
    "-of", "csv=p=0", local]).stdout.toString().trim().split(",");
  const [codec, hauteur] = [h[0], Number(h[1])];
  if (codec === "h264" && hauteur <= 720 && local.toLowerCase().endsWith(".mp4")) {
    if (local !== cible) copyFileSync(local, cible);
    return cible;
  }
  const r = Bun.spawnSync([programme("ffmpeg"), ...argsReduction(local, cible)], { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`réduction à 720p impossible : ${r.stderr.toString().slice(-300)}`);
  return cible;
}
