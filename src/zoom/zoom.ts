// Zoom automatique sur les clics : fonctions pures. Les clics datés d'un enregistrement deviennent des images clés de
// caméra { t, echelle, cx, cy } (centre en pixels de l'enregistrement), puis une caméra interpolée et le style CSS d'une
// vidéo posée dans un cadre.

export type Clic = { t: number; x: number; y: number };
export type Taille = { largeur: number; hauteur: number };
export type ImageCle = { t: number; echelle: number; cx: number; cy: number };
export type Camera = { echelle: number; cx: number; cy: number };

export type OptionsZoom = {
  echelle: number; // zoom sur un clic (1,6 à 2)
  anticipation: number; // le zoom est atteint ce nombre de secondes avant le clic
  approche: number; // durée de la montée en zoom (depuis un plan large)
  maintien: number; // le zoom reste après le dernier clic d'un groupe
  retour: number; // durée du retour à 1
  ecartGlisse: number; // sous cet écart (s) entre deux clics, on glisse sans dézoomer
};

export const ZOOM_PAR_DEFAUT: OptionsZoom = { echelle: 1.8, anticipation: 0.15, approche: 0.7, maintien: 0.8, retour: 0.8, ecartGlisse: 2.5 };

const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Centre ramené pour que la caméra ne montre jamais hors de l'enregistrement.
export function bornerCentre(echelle: number, cx: number, cy: number, taille: Taille): { cx: number; cy: number } {
  const e = Math.max(1, echelle);
  const demiL = taille.largeur / (2 * e);
  const demiH = taille.hauteur / (2 * e);
  return { cx: borner(cx, demiL, taille.largeur - demiL), cy: borner(cy, demiH, taille.hauteur - demiH) };
}

// Courbe cubique d'entrée-sortie : vitesse nulle aux deux bouts, finit exactement à 1.
export function douceur(p: number): number {
  const x = borner(p, 0, 1);
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
}

export function imagesClesZoom(clics: Clic[], taille: Taille, options: Partial<OptionsZoom> = {}): ImageCle[] {
  const o = { ...ZOOM_PAR_DEFAUT, ...options };
  const centre = { cx: taille.largeur / 2, cy: taille.hauteur / 2 };
  const valides = clics
    .filter((c) => Number.isFinite(c.t) && Number.isFinite(c.x) && Number.isFinite(c.y) && c.t >= 0)
    .sort((a, b) => a.t - b.t);
  if (!valides.length) return [];

  // Groupes de clics enchaînés par des écarts courts.
  const groupes: Clic[][] = [];
  for (const c of valides) {
    const dernier = groupes[groupes.length - 1];
    if (dernier && c.t - dernier[dernier.length - 1].t < o.ecartGlisse) dernier.push(c);
    else groupes.push([c]);
  }

  const brut: ImageCle[] = [];
  const zoome = (t: number, c: Clic): ImageCle => ({ t, echelle: o.echelle, ...bornerCentre(o.echelle, c.x, c.y, taille) });
  const large = (t: number): ImageCle => ({ t, echelle: 1, ...centre });

  for (const g of groupes) {
    const premier = g[0];
    const dernier = g[g.length - 1];
    brut.push(large(premier.t - o.anticipation - o.approche));
    for (const c of g) brut.push(zoome(c.t - o.anticipation, c));
    brut.push(zoome(dernier.t + o.maintien, dernier));
    brut.push(large(dernier.t + o.maintien + o.retour));
  }

  // Temps strictement croissants et positifs (un début négatif est ramené à 0 en gardant la suite).
  const sortie: ImageCle[] = [];
  for (const k of brut) {
    const t = Math.max(0, k.t);
    const prec = sortie[sortie.length - 1];
    if (prec && t <= prec.t) {
      // Deux images au même instant : la plus zoomée gagne (le zoom prime sur le plan large).
      if (k.echelle > prec.echelle) sortie[sortie.length - 1] = { ...k, t: prec.t };
      continue;
    }
    sortie.push({ ...k, t });
  }
  return sortie;
}

// Caméra à l'instant t : interpolation douce entre deux images clés, constante avant la première et après la dernière.
export function cameraA(images: ImageCle[], t: number, taille?: Taille): Camera {
  if (!images.length) return { echelle: 1, cx: taille ? taille.largeur / 2 : 0, cy: taille ? taille.hauteur / 2 : 0 };
  const premiere = images[0];
  const derniere = images[images.length - 1];
  if (t <= premiere.t) return { echelle: premiere.echelle, cx: premiere.cx, cy: premiere.cy };
  if (t >= derniere.t) return { echelle: derniere.echelle, cx: derniere.cx, cy: derniere.cy };
  let i = 0;
  while (i < images.length - 2 && t >= images[i + 1].t) i++;
  const a = images[i];
  const b = images[i + 1];
  const p = douceur((t - a.t) / (b.t - a.t));
  const camera = { echelle: a.echelle + (b.echelle - a.echelle) * p, cx: a.cx + (b.cx - a.cx) * p, cy: a.cy + (b.cy - a.cy) * p };
  return taille ? { ...camera, ...bornerCentre(camera.echelle, camera.cx, camera.cy, taille) } : camera;
}

// Style d'une vidéo (ou image) qui remplit `cadre` et représente l'enregistrement de taille `enregistrement` :
// le point (cx, cy) de l'enregistrement va au centre du cadre, agrandi de `echelle`.
export function transformCamera(camera: Camera, cadre: Taille, enregistrement: Taille = cadre): { transform: string; transformOrigin: string } {
  const kx = cadre.largeur / enregistrement.largeur;
  const ky = cadre.hauteur / enregistrement.hauteur;
  const e = Math.max(1, camera.echelle);
  const c = bornerCentre(e, camera.cx, camera.cy, enregistrement);
  const tx = cadre.largeur / 2 - c.cx * kx * e;
  const ty = cadre.hauteur / 2 - c.cy * ky * e;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { transform: `translate(${r(tx)}px, ${r(ty)}px) scale(${r(e * 10000) / 10000})`, transformOrigin: "0 0" };
}

// Où un point de l'enregistrement tombe dans le cadre, caméra comprise (même calcul que transformCamera) : le curseur
// dessiné par-dessus la vidéo suit ainsi le zoom.
export function pointDansCadre(camera: Camera, cadre: Taille, enregistrement: Taille, x: number, y: number): { x: number; y: number } {
  const kx = cadre.largeur / enregistrement.largeur;
  const ky = cadre.hauteur / enregistrement.hauteur;
  const e = Math.max(1, camera.echelle);
  const c = bornerCentre(e, camera.cx, camera.cy, enregistrement);
  return { x: cadre.largeur / 2 + (x - c.cx) * kx * e, y: cadre.hauteur / 2 + (y - c.cy) * ky * e };
}
