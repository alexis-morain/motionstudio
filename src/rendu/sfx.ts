// Mixage des bruitages sous l'audio d'un MP4 (lot 2.5). À appeler AVANT normaliser() de son.ts :
// la normalisation à -15 LUFS doit porter sur le mix final.
import { join } from "node:path";
import { DOSSIER_BRUITAGES, type Bruitage } from "../bruitages";
import { pistesBruitages, type RepereSfx } from "../film/reperes-sfx";
import { programme } from "../chemins";

export type SonChoisi = { fichier: string; image: number; volume: number };

// Associe chaque repère à un fichier du catalogue (pistesBruitages, partagé avec le rendu web), dans `dossier`.
export function choisirSons(reperes: RepereSfx[], catalogue: Record<string, Bruitage>, dossier = DOSSIER_BRUITAGES): SonChoisi[] {
  return pistesBruitages(reperes, catalogue).map((p) => ({ ...p, fichier: join(dossier, p.fichier) }));
}

// Commande ffmpeg : chaque son est retardé (adelay) puis amix avec la piste d'origine, sans normalisation
// d'amix (normalize=0) pour garder les volumes voulus. Sans piste audio, un silence de la durée du film sert de base.
export function commandeMixage(o: { mp4: string; sortie: string; sons: SonChoisi[]; fps: number; avecAudio: boolean; duree: number }): string[] {
  const entrees = ["-i", o.mp4];
  let base = "[0:a]";
  let premier = 1;
  if (!o.avecAudio) {
    entrees.push("-f", "lavfi", "-t", o.duree.toFixed(3), "-i", "anullsrc=r=48000:cl=stereo");
    base = "[1:a]";
    premier = 2;
  }
  o.sons.forEach((s) => entrees.push("-i", s.fichier));
  const filtres = o.sons.map((s, k) => {
    const ms = Math.round((s.image / o.fps) * 1000);
    return `[${premier + k}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${s.volume.toFixed(3)}[s${k}]`;
  });
  const etiquettes = o.sons.map((_, k) => `[s${k}]`).join("");
  filtres.push(`${base}aformat=sample_rates=48000:channel_layouts=stereo[b]`);
  filtres.push(`[b]${etiquettes}amix=inputs=${o.sons.length + 1}:duration=first:normalize=0:dropout_transition=0[a]`);
  return [
    programme("ffmpeg"), "-v", "error", "-y", ...entrees,
    "-filter_complex", filtres.join(";"),
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", o.duree.toFixed(3),
    o.sortie,
  ];
}

function sonde(mp4: string): { avecAudio: boolean; duree: number } {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", mp4]);
  const j = JSON.parse(r.stdout.toString() || "{}");
  return { avecAudio: (j.streams ?? []).some((s: { codec_type: string }) => s.codec_type === "audio"), duree: Number(j.format?.duration) };
}

// Mixe les repères sous l'audio de `mp4` et écrit `sortie` ; sans repère, copie simplement l'entrée.
export function mixerBruitages(mp4: string, reperes: RepereSfx[], catalogue: Record<string, Bruitage>, sortie: string, fps = 30, dossier = DOSSIER_BRUITAGES): void {
  const { avecAudio, duree } = sonde(mp4);
  if (!(duree > 0)) throw new Error(`mixerBruitages : durée illisible pour ${mp4}`);
  const sons = choisirSons(reperes, catalogue, dossier);
  const cmd = sons.length
    ? commandeMixage({ mp4, sortie, sons, fps, avecAudio, duree })
    : [programme("ffmpeg"), "-v", "error", "-y", "-i", mp4, "-c", "copy", sortie];
  const r = Bun.spawnSync(cmd, { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`mixage des bruitages : ${r.stderr.toString()}`);
}
