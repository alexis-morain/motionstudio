// Montage d'une prise face caméra : la commande ffmpeg qui assemble les segments gardés (fondus audio de 15 ms
// aux raccords, pas de saut audible), puis son exécution -> facecam/prise-montee.mp4 + carte.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { planDeCoupe, recalerSurCarte, type Carte } from "./coupes";
import type { PriseImportee } from "./import";
import { programme } from "../chemins";

const n = (x: number) => x.toFixed(3);

export type OptionsCommande = { aAudio?: boolean; fps?: number };

// Arguments de ffmpeg (sans le mot « ffmpeg »). Un segment = un trim vidéo + un atrim audio avec fondu d'entrée et de sortie.
export function commandeMontage(entree: string, carte: Carte, sortie: string, opt: OptionsCommande = {}): string[] {
  if (!carte.segments.length) throw new Error("plan de coupe vide : rien à monter");
  const aAudio = opt.aAudio ?? true;
  const filtres: string[] = [];
  const liens: string[] = [];
  carte.segments.forEach((s, i) => {
    const { debut, fin } = s.source;
    const longueur = fin - debut;
    filtres.push(`[0:v]trim=start=${n(debut)}:end=${n(fin)},setpts=PTS-STARTPTS${opt.fps ? `,fps=${opt.fps}` : ""}[v${i}]`);
    liens.push(`[v${i}]`);
    if (aAudio) {
      const f = Math.min(carte.fondu, longueur / 2);
      filtres.push(
        `[0:a]atrim=start=${n(debut)}:end=${n(fin)},asetpts=PTS-STARTPTS,afade=t=in:d=${n(f)},afade=t=out:st=${n(longueur - f)}:d=${n(f)}[a${i}]`,
      );
      liens.push(`[a${i}]`);
    }
  });
  filtres.push(`${liens.join("")}concat=n=${carte.segments.length}:v=1:a=${aAudio ? 1 : 0}[v]${aAudio ? "[a]" : ""}`);
  return [
    "-v", "error", "-y", "-i", entree,
    "-filter_complex", filtres.join(";"),
    "-map", "[v]", ...(aAudio ? ["-map", "[a]"] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    ...(aAudio ? ["-c:a", "aac", "-b:a", "192k"] : []),
    "-movflags", "+faststart", sortie,
  ];
}

export type ResultatMontage = { fichier: string; carte: Carte; dureeSource: number; duree: number };

// Lit facecam/prise.json (écrit par importerPrise), calcule le plan de coupe, monte la prise.
// Écrit facecam/prise-montee.mp4 et facecam/carte.json { carte, mots } (mots recalés sur la carte, pour les sous-titres).
export function monterPrise(dossierFilm: string, opt: { silenceMin?: number; marge?: number } = {}): ResultatMontage {
  const dossier = join(dossierFilm, "facecam");
  const prise = JSON.parse(readFileSync(join(dossier, "prise.json"), "utf8")) as PriseImportee;
  const carte = planDeCoupe(prise.mots, prise.silences, prise.duree, opt);
  const fichier = join(dossier, "prise-montee.mp4");
  mkdirSync(dossier, { recursive: true });
  const c = Bun.spawnSync([programme("ffmpeg"), ...commandeMontage(join(dossier, prise.fichier), carte, fichier, { aAudio: prise.aAudio })]);
  if (c.exitCode !== 0) throw new Error(`montage impossible : ${c.stderr.toString().slice(0, 300)}`);
  const mots = recalerSurCarte(prise.mots, carte);
  writeFileSync(join(dossier, "carte.json"), JSON.stringify({ carte, mots }, null, 2));
  return { fichier, carte, dureeSource: prise.duree, duree: carte.duree };
}
