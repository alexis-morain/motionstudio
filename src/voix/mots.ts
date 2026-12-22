// Temps de chaque mot d'une voix off, pour les sous-titres animés : whisper-cli écoute la voix, puis le résultat est
// RECALÉ sur le texte connu (whisper entend parfois de travers, le film doit afficher le texte écrit, ponctuation comprise).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { modeleWhisper, programme } from "../chemins";
import { argsWhisper, lireJsonWhisper, recaler, type Mot } from "./recaler";

export * from "./recaler";

const MODELE = modeleWhisper(process.env);

// Écoute un fichier de voix : WAV 16 kHz mono, puis whisper-cli en français, un mot par segment.
export function ecouterVoix(fichier: string, dossierTmp: string, langue = "fr", amorce?: string): Mot[] {
  if (!existsSync(MODELE)) throw new Error(`modèle whisper absent : ${MODELE}`);
  mkdirSync(dossierTmp, { recursive: true });
  const wav = join(dossierTmp, "voix.wav");
  const c = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", fichier, "-ar", "16000", "-ac", "1", wav]);
  if (c.exitCode !== 0) throw new Error(`conversion impossible : ${c.stderr.toString().slice(0, 200)}`);
  const base = join(dossierTmp, "voix");
  const w = Bun.spawnSync([programme("whisper-cli"), ...argsWhisper(MODELE, wav, langue, base, amorce)]);
  if (w.exitCode !== 0) throw new Error(`whisper-cli a échoué : ${w.stderr.toString().slice(0, 200)}`);
  return lireJsonWhisper(JSON.parse(readFileSync(`${base}.json`, "utf8")));
}

export function empreinteMots(texte: string, fichier: string): string {
  return createHash("sha1").update(texte).update("\0").update(readFileSync(fichier)).digest("hex").slice(0, 16);
}

type CacheMots = { empreinte: string; mots: Mot[] };

// Mots d'une voix, recalés sur son texte, rangés à côté du fichier de voix (`sortie`). Un texte et un fichier inchangés ne sont pas réécoutés.
export function motsDeVoix(texte: string, fichier: string, sortie: string, duree?: number, langue = "fr"): Mot[] {
  const empreinte = empreinteMots(texte, fichier);
  if (existsSync(sortie)) {
    const cache = JSON.parse(readFileSync(sortie, "utf8")) as CacheMots;
    if (cache.empreinte === empreinte) return cache.mots;
  }
  const tmp = join("/private/tmp", `ms-mots-${empreinte}`);
  try {
    const mots = recaler(ecouterVoix(fichier, tmp, langue), texte, duree);
    mkdirSync(dirname(sortie), { recursive: true });
    writeFileSync(sortie, JSON.stringify({ empreinte, mots } satisfies CacheMots, null, 2));
    return mots;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Pour chaque scène à voix du storyboard d'un dossier : voix/scene-N.mots.json (N = rang de la scène à partir de 1).
// Renvoie les mots par rang de scène (indice 0 = première scène) ; null pour une scène sans voix.
// Les temps sont relatifs au début de la voix : dans le film, elle part 0,25 s après le début de la scène.
export function motsDuFilm(dossier: string): (Mot[] | null)[] {
  const storyboard = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")) as {
    scenes: { voix?: { texte?: string; fichier?: string; duree?: number } | null }[];
  };
  return storyboard.scenes.map((s, i) => {
    if (!s.voix?.texte || !s.voix.fichier) return null;
    return motsDeVoix(s.voix.texte, join(dossier, s.voix.fichier), join(dossier, "voix", `scene-${i + 1}.mots.json`), s.voix.duree);
  });
}
