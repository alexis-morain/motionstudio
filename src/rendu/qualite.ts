// Qualité d'export (lot 2.1) : le film se compose toujours à sa taille de base (1920 de large en 16:9), puis Remotion
// le rend à une échelle. En 4K, l'écran de rendu est en 2× : l'anti-tremblement ne double pas une seconde fois.
import { dimensions, type Format } from "../film/schema";

export const QUALITES = ["720p", "1080p", "4k"] as const;
export type Qualite = (typeof QUALITES)[number];

export const echelleQualite = (q: Qualite) => (q === "720p" ? 2 / 3 : q === "4k" ? 2 : 1);

export function dimensionsRendues(f: Format, q: Qualite) {
  const { largeur, hauteur } = dimensions(f);
  const e = echelleQualite(q);
  const pair = (n: number) => 2 * Math.round((n * e) / 2);
  return { largeur: pair(largeur), hauteur: pair(hauteur) };
}

export function lireQualite(v: unknown): Qualite {
  if (v === undefined || v === null || v === "") return "1080p";
  const q = String(v).toLowerCase();
  if (!(QUALITES as readonly string[]).includes(q)) throw new Error(`qualité « ${v} » : 720p, 1080p ou 4k`);
  return q as Qualite;
}
