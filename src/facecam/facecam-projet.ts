// Prise face caméra posée dans un projet du studio web (lot W6) : le pendant de poserFacecam (integrer.ts), sans
// ffmpeg ni whisper-cli. Même chaîne : silences, transcription, plan de coupe sans silences ni hésitations, montage,
// mots recalés, repères, scène « facecam » avant la fin. Décodage, oreille et montage sont injectés (navigateur :
// Web Audio, whisper WebGPU, Mediabunny). Mêmes fichiers que le Mac : facecam/prise.<ext>, prise.json,
// prise-montee.mp4, carte.json. Pur : navigateur et Bun.
import { preparerFilm, sansCodes } from "../film/preparation";
import type { Film } from "../film/schema";
import { storyboardMarkdown } from "../storyboard/markdown";
import { lireJson, type Stockage } from "../stockage/stockage";
import type { Ecouteur } from "../voix/ecoute";
import type { Mot } from "../voix/recaler";
import { encoderWav } from "../son/wav";
import { planDeCoupe, recalerSurCarte, type Carte, type Intervalle } from "./coupes";
import { choisirReperes } from "./mots-cles";
import { amorceDuFilm, insererFacecam, sceneFacecam } from "./scene";
import { detecterSilencesPcm } from "./silences-pcm";

export type PriseDecodee = { duree: number; largeur: number; hauteur: number; aAudio: boolean; pcm: Float32Array; frequence: number };
export type OutilsFacecam = {
  decoder(prise: Blob): Promise<PriseDecodee>; // pcm : mono, 16 kHz conseillé (whisper)
  ecouteur: Ecouteur;
  monter(prise: Blob, carte: Carte, aAudio: boolean): Promise<Blob>; // MP4 monté
  progres?: (etape: string) => void;
};

const EXTENSIONS = /\.(mp4|mov|m4v|webm)$/i;

export async function poserFacecamProjet(s: Stockage, projet: string, prise: File, outils: OutilsFacecam, o: { insert?: string; position?: number } = {}) {
  const brut = await lireJson<Film>(s, projet, "storyboard.json");
  if (!brut) throw new Error("pas de storyboard : créer le film d'abord (la face caméra s'insère dans un film)");
  const ext = EXTENSIONS.exec(prise.name)?.[1]?.toLowerCase();
  if (!ext) throw new Error(`format non pris en charge : ${prise.name} (MP4, MOV ou WebM attendu)`);
  const nom = `prise.${ext}`;
  await s.ecrire(projet, `facecam/${nom}`, prise);
  outils.progres?.("lecture de la prise");
  const d = await outils.decoder(prise);
  const silences: Intervalle[] = d.aAudio ? detecterSilencesPcm(d.pcm, d.frequence) : [{ debut: 0, fin: d.duree }];
  const etude = await lireJson<{ titre?: string; h1?: string; captures?: { desktop?: string } }>(s, projet, "etude.json") ?? {};
  const p = await lireJson<{ brief?: string; langue?: string }>(s, projet, "projet.json") ?? {};
  let mots: Mot[] = [];
  if (d.aAudio) {
    outils.progres?.("transcription");
    const wav = new Blob([encoderWav(d.pcm, d.frequence) as BlobPart], { type: "audio/wav" });
    mots = await outils.ecouteur.ecouter(wav, { langue: String(p.langue ?? "fr").slice(0, 2), amorce: amorceDuFilm(etude) || undefined });
  }
  await s.ecrire(projet, "facecam/prise.json", JSON.stringify({ fichier: nom, duree: d.duree, largeur: d.largeur, hauteur: d.hauteur, aAudio: d.aAudio, silences, mots }, null, 2));
  const carte = planDeCoupe(mots, silences, d.duree);
  if (!carte.segments.length) throw new Error("rien à garder dans cette prise (silence de bout en bout)");
  outils.progres?.("montage");
  await s.ecrire(projet, "facecam/prise-montee.mp4", await outils.monter(prise, carte, d.aAudio));
  const motsSortie = recalerSurCarte(mots, carte);
  await s.ecrire(projet, "facecam/carte.json", JSON.stringify({ carte, mots: motsSortie }, null, 2));
  const reperes = choisirReperes(motsSortie, { brief: String(p.brief ?? "") });
  const scene = sceneFacecam(carte, motsSortie, reperes, o.insert ?? etude.captures?.desktop);
  const { film, ajustements } = preparerFilm(insererFacecam(brut, scene, o.position));
  const propre = sansCodes(film);
  await s.ecrire(projet, "storyboard.json", JSON.stringify(propre, null, 2));
  await s.ecrire(projet, "STORYBOARD.md", storyboardMarkdown(propre, ajustements));
  return { duree: carte.duree, dureeSource: d.duree, reperes: reperes.length, mots: motsSortie.length };
}
