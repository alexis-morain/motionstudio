// Contrôle du filigrane sur des images RGBA (lot 1.3, retour du checker) : même règle que le contrôle par ffmpeg
// (src/rendu/filigrane.ts), pour le studio web qui n'a pas ffmpeg. Boîte de la pastille prise dans l'image de
// référence (alpha opaque, sans les demi-cercles ni 3 px de bord), écart moyen RGB entre la référence et l'image vue.
// Pur.
export type Boite = { x: number; y: number; l: number; h: number };
export const SEUIL_ECART = 12;

export function boiteOpaque(rgba: Uint8ClampedArray | Uint8Array, largeur: number, hauteur: number): Boite {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    if (rgba[(y * largeur + x) * 4 + 3] > 250) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  if (x1 < 0) throw new Error("image du filigrane vide");
  const m = 3, h = y1 - y0 + 1, rayon = h / 2;
  return { x: Math.round(x0 + rayon), y: y0 + m, l: Math.max(4, Math.round(x1 - x0 + 1 - 2 * rayon)), h: Math.max(4, h - 2 * m) };
}

/** Écart moyen (0 à 255) des canaux RGB dans la boîte ; les deux images ont la même taille. */
export function ecartBoite(reference: Uint8ClampedArray | Uint8Array, vue: Uint8ClampedArray | Uint8Array, largeur: number, b: Boite): number {
  let s = 0, n = 0;
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.l; x++) {
    const i = (y * largeur + x) * 4;
    for (let c = 0; c < 3; c++) { s += Math.abs(reference[i + c] - vue[i + c]); n++; }
  }
  return n ? s / n : 255;
}

/**
 * Images à contrôler (quatrième retour du checker) : une par seconde au moins (au milieu de chaque seconde), plus
 * `hasard` positions tirées par `tirer` (un générateur de l'appelant : Bun ou la page du studio, jamais la page des
 * scènes, qui ne peut donc pas savoir lesquelles seront regardées). Indices d'images, triés, sans doublon.
 */
export function imagesDeControle(images: number, fps: number, hasard: number, tirer: () => number): number[] {
  const n = Math.max(1, images);
  const choix = new Set<number>();
  for (let t = 0; t * fps < n; t++) choix.add(Math.min(n - 1, Math.round(t * fps + fps / 2)));
  choix.add(n - 1);
  for (let k = 0; k < hasard; k++) choix.add(Math.min(n - 1, Math.floor(tirer() * n)));
  return [...choix].sort((a, b) => a - b);
}

/** Tirage cryptographique dans [0, 1) : WebCrypto, dans Bun comme dans le navigateur. */
export const tirageSur = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
