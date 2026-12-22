// Musique générée, partie pure (lot 0.5) : partagée par le moteur (generer.ts, integrer.ts, fournisseur.ts) et le
// studio web (musique-projet.ts). Sans disque ni process.
import { DUREE_MIN, type Scene } from "../film/schema";

export const CREDIT_LYRIA_SERVICE = "Musique générée par Lyria (Google)";
export const FONDU_SORTIE = 1.5; // s

/** Prompt construit depuis le film : humeur, durée, rythme (scènes courtes → tempo plus vif). Anglais, Lyria y répond mieux. */
export function promptMusique(o: { humeur: string; dureeS: number; nbScenes: number }): string {
  const moyenne = o.dureeS / Math.max(1, o.nbScenes);
  const rythme = moyenne < 3.5 ? "fast, about 125 BPM, driving" : moyenne < 5.5 ? "medium, about 110 BPM" : "slow and spacious, about 90 BPM";
  return [
    `Instrumental background music for a ${Math.round(o.dureeS)}-second product video, no vocals, no lyrics.`,
    `Mood: ${o.humeur}. Tempo: ${rythme}.`,
    "Clear rhythmic accents on the beat so video cuts can land on them, steady build, clean resolved ending.",
  ].join(" ");
}

/** Marqueurs de sections : lignes portant un horodatage m:ss ou m:ss.d, avec ou sans crochets. */
export function lireSections(texte: string): number[] {
  const t: number[] = [];
  for (const m of texte.matchAll(/(\d{1,2}):(\d{2}(?:\.\d+)?)/g)) t.push(Number(m[1]) * 60 + Number(m[2]));
  return t;
}

// Une coupe bouge de 0,25 s au plus, sans raccourcir une scène sous sa voix (+0,6 s) ni sous le minimum du gabarit.
export function bornesCalage(s: Scene): [number, number] {
  const bas = Math.max(s.duree - 0.25, DUREE_MIN[s.type], s.voix?.duree ? s.voix.duree + 0.6 : 0);
  return [Math.round(Math.min(bas, s.duree) * 100) / 100, Math.round((s.duree + 0.25) * 100) / 100];
}

