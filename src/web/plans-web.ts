// Plans d'une vidéo de référence dans le studio web (lot W8) : la vidéo copiée en OPFS est lue par un élément <video> de
// la page, une image toutes les 0,4 s ramenée à 48 × 27 ; une coupe est un fort changement de la répartition des
// couleurs (histogramme de 4 × 4 × 4 classes, distance de 0 à 1) entre deux images voisines : un mouvement de caméra ou de
// sujet change peu la répartition, une coupe la change presque toujours (la différence image à image se trompait sur les
// vidéos nerveuses). Mesuré le 15/12/2026 sur trois vidéos réelles contre ffmpeg (scène > 0,3) : à 0,3, un post LinkedIn
// donne 4 coupes contre 5, une démo Vimeo de 2 min 23 en donne 46 contre 51, un Reel nerveux 11 contre 5 (sur-découpé : les
// plans de moins de 0,6 s sont fusionnés). À 0,35 la démo Vimeo tombait à 36 ; la précision est de 0,4 s. Puis une
// image clé JPEG au milieu de chaque plan pour la fiche de style.
import { DUREE_REFERENCE_MAX_S } from "../reference/echecs";
import { DUREE_MIN_PLAN, fusionnerPlansCourts, plansDepuisCoupes, type Plan } from "../reference/plans";

export const PAS_ECHANTILLON_S = 0.4;
export const SEUIL_COUPE_WEB = 0.3;
const L = 48, H = 27;

export type Mesure = { t: number; d: number };
export const CLASSES_COULEUR = 64;

/** Pure : répartition des couleurs d'une image RGBA (4 classes par canal, 64 en tout), somme 1. */
export function histogrammeCouleurs(rgba: ArrayLike<number>): Float32Array {
  const n = Math.floor(rgba.length / 4);
  const h = new Float32Array(CLASSES_COULEUR);
  for (let i = 0; i < n; i++) h[(rgba[i * 4] >> 6) * 16 + (rgba[i * 4 + 1] >> 6) * 4 + (rgba[i * 4 + 2] >> 6)] += 1 / n;
  return h;
}

/** Pure : distance de 0 (même répartition) à 1 (aucune couleur en commun) entre deux histogrammes. */
export function distanceHistogrammes(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / 2;
}
export type DetectionPlans = { duree: number; plans: Plan[]; images: Blob[] };

/**
 * Pure : instants des coupes d'après les différences mesurées entre images voisines (`d` : distance des histogrammes de
 * couleurs, de 0 à 1, entre l'image à `t` et la précédente). Un fondu qui dépasse le seuil sur deux mesures de suite ne
 * compte qu'une fois, à sa mesure la plus forte.
 */
export function coupesDepuisDifferences(mesures: Mesure[], seuil = SEUIL_COUPE_WEB): number[] {
  const coupes: Mesure[] = [];
  for (const m of mesures) {
    if (m.d <= seuil) continue;
    const dernier = coupes.at(-1);
    if (dernier && m.t - dernier.t <= PAS_ECHANTILLON_S * 1.5) { if (m.d > dernier.d) coupes[coupes.length - 1] = m; continue; }
    coupes.push(m);
  }
  return coupes.map((c) => c.t);
}

export const milieuxDesPlans = (plans: Plan[]) => plans.map((p) => (p.debut + p.fin) / 2);

export class ErreurVideoReference extends Error {
  constructor(readonly code: "illisible" | "trop-longue", message: string) { super(message); this.name = "ErreurVideoReference"; }
}

function attendre(v: HTMLVideoElement, evenement: string, erreurSiEchec: string): Promise<void> {
  return new Promise((ok, non) => {
    const fin = (e: Event) => { v.removeEventListener(evenement, fin); v.removeEventListener("error", echec); void e; ok(); };
    const echec = () => { v.removeEventListener(evenement, fin); v.removeEventListener("error", echec); non(new ErreurVideoReference("illisible", erreurSiEchec)); };
    v.addEventListener(evenement, fin);
    v.addEventListener("error", echec);
  });
}

const aller = async (v: HTMLVideoElement, t: number) => { const p = attendre(v, "seeked", "lecture de la vidéo impossible"); v.currentTime = t; await p; };

/** Coupes, plans et images clés d'une vidéo (dans la page : <video> et canvas). */
export async function detecterPlansWeb(video: Blob, o: { pas?: number; seuil?: number; progres?: (p: number) => void } = {}): Promise<DetectionPlans> {
  const pas = o.pas ?? PAS_ECHANTILLON_S;
  const adresse = URL.createObjectURL(video);
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.playsInline = true;
  try {
    const charge = attendre(v, "loadeddata", "Cette vidéo ne se lit pas dans le navigateur : importe-la en MP4 (H.264).");
    v.src = adresse;
    await charge;
    const duree = v.duration;
    if (!Number.isFinite(duree) || duree <= 0) throw new ErreurVideoReference("illisible", "Cette vidéo ne se lit pas dans le navigateur : importe-la en MP4 (H.264).");
    if (duree > DUREE_REFERENCE_MAX_S + 5) throw new ErreurVideoReference("trop-longue", `La vidéo de référence dépasse ${DUREE_REFERENCE_MAX_S / 60} minutes : coupe-la, ou importe un extrait.`);
    const toile = document.createElement("canvas");
    toile.width = L; toile.height = H;
    const c = toile.getContext("2d", { willReadFrequently: true })!;
    const couleurs = () => { c.drawImage(v, 0, 0, L, H); return histogrammeCouleurs(c.getImageData(0, 0, L, H).data); };
    const mesures: Mesure[] = [];
    let avant: Float32Array | null = null;
    for (let t = 0; t < duree - 0.05; t += pas) {
      await aller(v, t);
      const g = couleurs();
      if (avant) mesures.push({ t: Math.round(t * 1000) / 1000, d: distanceHistogrammes(avant, g) });
      avant = g;
      o.progres?.(t / duree);
    }
    const plans = fusionnerPlansCourts(plansDepuisCoupes(coupesDepuisDifferences(mesures, o.seuil), duree), DUREE_MIN_PLAN);
    // Image clé au milieu de chaque plan : 540 px de haut au plus, JPEG.
    const h = Math.min(540, v.videoHeight || 540), l = Math.round(((v.videoWidth || 960) * h) / (v.videoHeight || 540));
    const cle = document.createElement("canvas");
    cle.width = l; cle.height = h;
    const cc = cle.getContext("2d")!;
    const images: Blob[] = [];
    for (const m of milieuxDesPlans(plans)) {
      await aller(v, Math.min(m, duree - 0.05));
      cc.drawImage(v, 0, 0, l, h);
      images.push(await new Promise<Blob>((ok, non) => cle.toBlob((b) => (b ? ok(b) : non(new Error("image clé impossible"))), "image/jpeg", 0.82)));
    }
    return { duree, plans, images };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(adresse);
  }
}
