// Temps forts d'une musique, partie pure (lot 0.5, partagée avec le studio web) : énergie par petites fenêtres sur un
// PCM mono, puis calage des durées de scènes sur ces instants. Le PCM vient de ffmpeg sur le Mac (temps-forts.ts) ou
// du décodage Web Audio dans le navigateur.

export const HZ = 11025; // assez pour les attaques, léger à décoder
const FENETRE = 220; // 20 ms
const PAS = 110; // 10 ms
const ECART_MIN = 0.2; // deux attaques à moins de 200 ms n'en font qu'une

/** Instants (s) des attaques : pics du flux d'énergie positif, au-dessus de moyenne + 1,5 écart-type. */
export function detecterAttaques(x: Float32Array, hz = HZ): number[] {
  const fenetre = Math.round((FENETRE * hz) / HZ);
  const pas = Math.round((PAS * hz) / HZ);
  const n = Math.floor((x.length - fenetre) / pas);
  if (n < 3) return [];
  const e = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < fenetre; k++) s += x[i * pas + k] ** 2;
    e[i] = s / fenetre;
  }
  const flux = new Float64Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, e[i] - e[i - 1]);
  const moy = flux.reduce((s, v) => s + v, 0) / n;
  const ecart = Math.sqrt(flux.reduce((s, v) => s + (v - moy) ** 2, 0) / n);
  const seuil = Math.max(moy + 1.5 * ecart, 1e-6);
  const voisins = Math.round(ECART_MIN / (pas / hz) / 2);
  const pics: { t: number; v: number }[] = [];
  for (let i = 1; i < n; i++) {
    if (flux[i] < seuil) continue;
    let max = true;
    for (let j = Math.max(1, i - voisins); j <= Math.min(n - 1, i + voisins) && max; j++) if (flux[j] > flux[i]) max = false;
    if (max) pics.push({ t: (i * pas) / hz, v: flux[i] });
  }
  // Deux pics ex æquo trop proches : on garde le premier.
  const gardes: { t: number; v: number }[] = [];
  for (const p of pics) {
    const dernier = gardes.at(-1);
    if (dernier && p.t - dernier.t < ECART_MIN) {
      if (p.v > dernier.v) gardes[gardes.length - 1] = p;
    } else gardes.push(p);
  }
  return gardes.map((p) => p.t);
}

/** Réunit attaques et débuts de sections, triés, sans doublon à moins de 100 ms (la section prime). */
export function fusionnerTempsForts(attaques: number[], sections: number[] = []): number[] {
  const tous = [...sections.map((t) => ({ t, s: true })), ...attaques.map((t) => ({ t, s: false }))].sort((a, b) => a.t - b.t);
  const sortie: { t: number; s: boolean }[] = [];
  for (const c of tous) {
    const d = sortie.at(-1);
    if (d && c.t - d.t < 0.1) {
      if (c.s && !d.s) sortie[sortie.length - 1] = c;
    } else sortie.push(c);
  }
  return sortie.map((c) => c.t);
}

export const DECALAGE_MAX = 0.25; // s : au-delà, on laisse la coupe où elle est

/**
 * Décale chaque coupe d'au plus 0,25 s pour qu'elle tombe sur un temps fort.
 * Durées en secondes, travail en images. La coupe d'une transition est au milieu de son chevauchement :
 * coupe i = (somme des images des scènes 0..i) − i × transition − transition / 2. Décaler la coupe i allonge la scène i
 * et raccourcit la suivante du même nombre d'images : les coupes suivantes et la durée totale ne bougent pas.
 * Chaque scène reste dans ses bornes ; sinon le décalage est réduit à ce qui passe.
 */
export function caler(
  dureesScenes: number[],
  tempsForts: number[],
  bornes: [number, number][],
  fps: number,
  imagesTransition: number,
): number[] {
  const d = dureesScenes.map((s) => Math.round(s * fps));
  if (d.length < 2 || tempsForts.length === 0) return [...dureesScenes];
  const mini = bornes.map(([a]) => Math.ceil(a * fps - 1e-9));
  const maxi = bornes.map(([, b]) => Math.floor(b * fps + 1e-9));
  const maxImages = Math.floor(DECALAGE_MAX * fps + 1e-9);
  let debut = 0; // images cumulées des scènes 0..i
  for (let i = 0; i < d.length - 1; i++) {
    debut += d[i];
    const coupe = debut - i * imagesTransition - imagesTransition / 2; // en images
    let meilleur: number | null = null;
    for (const t of tempsForts) {
      const delta = Math.round(t * fps - coupe);
      if (Math.abs(delta) > maxImages) continue;
      if (meilleur === null || Math.abs(t * fps - coupe) < Math.abs(meilleur * fps - coupe)) meilleur = t;
    }
    if (meilleur === null) continue;
    let delta = Math.round(meilleur * fps - coupe);
    // Faisable : scène i dans [mini, maxi] après +delta, scène i+1 après −delta. Un départ déjà hors bornes ne bloque pas.
    const haut = Math.min(maxi[i] - d[i], d[i + 1] - mini[i + 1]);
    const bas = Math.max(mini[i] - d[i], d[i + 1] - maxi[i + 1]);
    delta = Math.min(Math.max(delta, Math.min(bas, 0)), Math.max(haut, 0));
    if (delta === 0) continue;
    d[i] += delta;
    d[i + 1] -= delta;
    debut += delta;
  }
  return d.map((n) => n / fps);
}
