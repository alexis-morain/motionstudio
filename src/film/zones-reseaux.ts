// Ce que l'interface de TikTok, Reels et Shorts couvre d'une vidéo 9:16 (lot C2), en parts du cadre : l'en-tête, la
// légende en bas, la colonne de boutons à droite. Valeurs d'une publication ordinaire, relevées en septembre 2026
// (uplonic.com/blog/vertical-video-safe-zones) ; les gabarits publicitaires des réseaux réservent davantage (35 % du bas).
import type { Cote, Rect } from "./mise-en-page";

export const RESEAUX = ["TikTok", "Reels", "Shorts"] as const;
export type Reseau = (typeof RESEAUX)[number];
export type Bande = Rect & { cote: Extract<Cote, "haut" | "bas" | "droite"> };

const MESURES: Record<Reseau, { haut: number; bas: number; colonne: number; de: number; a: number }> = {
  TikTok: { haut: 0.11, bas: 0.27, colonne: 0.16, de: 0.42, a: 0.73 },
  Reels: { haut: 0.1, bas: 0.22, colonne: 0.14, de: 0.48, a: 0.78 },
  Shorts: { haut: 0.11, bas: 0.17, colonne: 0.14, de: 0.44, a: 0.83 },
};

/** Bandes couvertes, en parts du cadre (0 à 1). */
export function bandesDe(r: Reseau): Bande[] {
  const m = MESURES[r];
  return [
    { cote: "haut", x: 0, y: 0, l: 1, h: m.haut },
    { cote: "bas", x: 0, y: 1 - m.bas, l: 1, h: m.bas },
    { cote: "droite", x: 1 - m.colonne, y: m.de, l: m.colonne, h: m.a - m.de },
  ];
}

export const estVertical = (c: { largeur: number; hauteur: number }) => c.hauteur / c.largeur > 1.5;
