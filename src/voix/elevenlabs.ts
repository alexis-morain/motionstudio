// ElevenLabs par le service (lot W6) : fonctions pures partagées par le Worker et le studio. Synthèse « with-timestamps »
// (temps de chaque caractère) changée en mots datés : les sous-titres n'ont alors pas besoin de whisper.
// Prix (plan, section 6) : 0,08 $ les 1 000 caractères en Multilingual v2, à l'usage (https://elevenlabs.io/pricing/api,
// relevé le 8/12/2026). Crédits : 1 par tranche de 30 s de voix (plan, grille provisoire), estimée à 450 caractères.
import type { Mot } from "./recaler";

export const MODELE_ELEVENLABS = "eleven_multilingual_v2";
export const PRIX_ELEVENLABS_USD_PAR_1000 = 0.08;
export const CARACTERES_PAR_TRANCHE = 450; // 30 s au débit de Thomas (2,63 mots/s, 5,7 caractères par mot)
export const TEXTE_VOIX_MAX = 500; // une voix de scène (400 au studio) ; la réponse rejouable tient dans D1

export const creditsVoix = (texte: string) => Math.max(1, Math.ceil(texte.length / CARACTERES_PAR_TRANCHE));
export const coutVoixUsd = (texte: string) => Math.round(texte.length * PRIX_ELEVENLABS_USD_PAR_1000 * 1e3) / 1e6;

export type Alignement = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };

// Les caractères se regroupent en mots aux espaces ; un mot va du début de son premier caractère à la fin du dernier.
export function motsDepuisAlignement(a: Alignement | null | undefined): Mot[] {
  if (!a?.characters?.length) return [];
  const mots: Mot[] = [];
  let texte = "";
  let debut = 0;
  let fin = 0;
  const pousser = () => { if (texte.trim()) mots.push({ texte: texte.trim(), debut: arrondir(debut), fin: arrondir(Math.max(debut, fin)) }); texte = ""; };
  a.characters.forEach((c, i) => {
    if (/\s/.test(c)) { pousser(); return; }
    if (!texte) debut = Number(a.character_start_times_seconds[i] ?? fin);
    texte += c;
    fin = Number(a.character_end_times_seconds[i] ?? debut);
  });
  pousser();
  return mots;
}

const arrondir = (x: number) => Math.round(x * 1000) / 1000;
