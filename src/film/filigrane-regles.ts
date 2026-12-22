// Filigrane du forfait gratuit (lot 1.3) : couleurs et place, sans navigateur. Sobre : une pastille en haut à droite,
// le nom du produit précédé d'un point d'accent, aux couleurs du film (surface ou fond, texte, accent), lisible quoi
// qu'il arrive (contraste 4,5 au moins). En haut : en bas, la pastille des sous-titres prend la place.
import { contraste } from "../etude/couleurs";

// Nom affiché (lot 2.1 : nom définitif « MotionStudio », décidé le 8/12). Le même dans toutes les langues.
export const TEXTE_FILIGRANE = "MotionStudio";
export const CONTRASTE_MIN = 4.5;
export const POLICE_MIN_PART = 0.018; // taille minimale de la police, en part du petit côté de l'image

type Charte = { fond: string; texte: string; accent: string; surface?: string };

export function couleursFiligrane(da: Charte): { fond: string; texte: string; point: string } {
  const fond = da.surface ?? da.fond;
  if (contraste(da.texte, fond) >= CONTRASTE_MIN) return { fond, texte: da.texte, point: da.accent };
  const sombre = "#111111", clair = "#ffffff";
  const meilleur = contraste(sombre, fond) >= contraste(clair, fond) ? sombre : clair;
  if (contraste(meilleur, fond) >= CONTRASTE_MIN) return { fond, texte: meilleur, point: da.accent };
  // Fond gris moyen : rien ne s'y lit assez ; pastille sombre, texte clair.
  return { fond: sombre, texte: clair, point: da.accent };
}

/** Place et taille en pixels de la composition, d'après son petit côté : la même écriture dans tous les formats. */
export function geometrieFiligrane(largeur: number, hauteur: number) {
  const unite = Math.min(largeur, hauteur);
  const police = Math.round(unite * 0.024);
  const marge = Math.round(unite * 0.03);
  return { police, marge, haut: marge, droite: marge };
}
