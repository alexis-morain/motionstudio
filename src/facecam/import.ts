// Import d'une prise face caméra (MP4/MOV) dans facecam/ du film : copie, sonde, silences, transcription whisper par mot.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { ecouterVoix, type Mot } from "../voix/mots";
import { lireSilences, type Intervalle } from "./coupes";
import { programme } from "../chemins";
import { amorceDuFilm } from "./scene";

export { amorceDuFilm } from "./scene";

export type PriseImportee = {
  fichier: string; // relatif à facecam/
  duree: number;
  largeur: number;
  hauteur: number;
  aAudio: boolean;
  silences: Intervalle[];
  mots: Mot[];
};

type Flux = { codec_type?: string; width?: number; height?: number };

// Lecture pure de la sortie JSON de ffprobe -show_streams -show_format.
export function lireSonde(json: { streams?: Flux[]; format?: { duration?: string } }) {
  const v = json.streams?.find((s) => s.codec_type === "video");
  return {
    duree: Number(json.format?.duration ?? 0),
    largeur: v?.width ?? 0,
    hauteur: v?.height ?? 0,
    aAudio: !!json.streams?.some((s) => s.codec_type === "audio"),
    aVideo: !!v,
  };
}

export function sonder(fichier: string) {
  const p = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_streams", "-show_format", "-of", "json", fichier]);
  if (p.exitCode !== 0) throw new Error(`fichier illisible : ${p.stderr.toString().slice(0, 200)}`);
  return lireSonde(JSON.parse(p.stdout.toString()));
}

export function detecterSilences(fichier: string, duree: number, seuilDb = -35, dureeMin = 0.35): Intervalle[] {
  const p = Bun.spawnSync([programme("ffmpeg"), "-v", "info", "-i", fichier, "-vn", "-af", `silencedetect=noise=${seuilDb}dB:d=${dureeMin}`, "-f", "null", "-"]);
  return lireSilences(p.stderr.toString(), duree);
}

export function importerPrise(dossierFilm: string, source: string): PriseImportee {
  const ext = extname(source).toLowerCase();
  if (![".mp4", ".mov", ".m4v"].includes(ext)) throw new Error(`format non pris en charge : ${basename(source)} (MP4 ou MOV attendu)`);
  const dossier = join(dossierFilm, "facecam");
  mkdirSync(dossier, { recursive: true });
  const nom = `prise${ext}`;
  copyFileSync(source, join(dossier, nom));
  const sonde = sonder(join(dossier, nom));
  if (!sonde.aVideo) throw new Error("la prise ne contient pas de vidéo");
  const silences = sonde.aAudio ? detecterSilences(join(dossier, nom), sonde.duree) : [{ debut: 0, fin: sonde.duree }];
  const tmp = join("/private/tmp", `ms-facecam-${process.pid}-${Date.now()}`);
  let mots: Mot[] = [];
  try {
    const etude = existsSync(join(dossierFilm, "etude.json")) ? JSON.parse(readFileSync(join(dossierFilm, "etude.json"), "utf8")) : {};
    if (sonde.aAudio) mots = ecouterVoix(join(dossier, nom), tmp, "fr", amorceDuFilm(etude) || undefined);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const prise: PriseImportee = { fichier: nom, duree: sonde.duree, largeur: sonde.largeur, hauteur: sonde.hauteur, aAudio: sonde.aAudio, silences, mots };
  writeFileSync(join(dossier, "prise.json"), JSON.stringify(prise, null, 2));
  return prise;
}
