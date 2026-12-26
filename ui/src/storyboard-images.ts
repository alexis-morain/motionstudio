// Storyboard en images (lot B1) : logique pure des vignettes. L'image montrée est celle que contrôle la mise en page :
// aux trois quarts de la scène, textes posés et transition de sortie pas commencée.
import { imagesDeControle } from "../../src/film/mise-en-page";
import { FPS, TRANSITION_IMAGES, type Film } from "../../src/film/schema";

export const vignettes = (f: Film): number[] => imagesDeControle(f);

/** Le même film sans aucun son à charger : une vignette ne joue rien. Les mots des sous-titres restent. Sans
    anti-tremblement non plus : ses calques en double définition, un par vignette, épuisaient la mémoire d'affichage.
    Sans le code des scènes libres : il ne tourne que dans l'aperçu et au rendu, jamais à la seule ouverture d'un film. */
export const filmDesVignettes = (f: Film): Film & { fluide: false } => ({
  ...f,
  fluide: false,
  musique: null,
  scenes: f.scenes.map((s) => ({
    ...s,
    ...(s.voix?.fichier ? { voix: { ...s.voix, fichier: undefined } } : {}),
    ...(s.type === "libre" ? { code: undefined } : {}),
  })) as Film["scenes"],
});

const MARGES = 20; // marges intérieures du bloc
const TEXTE_MIN = 44; // en dessous, un résumé ne se lit plus

/** Vignette d'un bloc de la timeline : sa largeur visible, et s'il reste de quoi lire le résumé à côté. */
export function formeVignette(bloc: number, hauteur: number, ratio: number): { largeur: number; texte: boolean } {
  const place = Math.max(0, Math.round(bloc) - MARGES);
  const largeur = Math.min(Math.round(hauteur * ratio), place);
  return { largeur, texte: place - largeur >= TEXTE_MIN };
}

/** Image où placer le lecteur pour une scène : juste après sa transition d'entrée, quand elle est posée. */
export function departScene(f: Film, i: number): number {
  if (!f.scenes[i]) return 15;
  const debut = f.scenes.slice(0, i).reduce((t, s) => t + Math.round(s.duree * FPS) - TRANSITION_IMAGES, 0);
  return debut + (i > 0 ? TRANSITION_IMAGES : 0) + 15;
}

/** Travaux après lesquels il y a un storyboard neuf à relire. */
export const ouvreLaPlanche = (type: string): boolean => type === "préparation" || type === "storyboard";
