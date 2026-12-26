// Règles du contrôle de mise en page, sans navigateur : des boîtes de texte mesurées entrent, des défauts sortent.
// La sonde (lint.tsx) mesure le DOM d'une image ; ces règles disent ce qui ne va pas, en clair pour le modèle.
import { dimensions, FPS, TRANSITION_IMAGES, type Format, type Scene } from "./schema";
import { lignesDeSousTitres, parametresSousTitres } from "./sous-titres-texte";
import { bandesDe, estVertical, RESEAUX, type Bande, type Reseau } from "./zones-reseaux";
import { tempsDesPoints } from "../storyboard/controles";

export type Rect = { x: number; y: number; l: number; h: number };
// Un nœud de texte : ses rectangles (un par ligne), la taille de sa police, les conteneurs qui le coupent
// (overflow hidden ou clip), et son groupe (le bloc qui le contient : les mots d'une même ligne animée).
// `bloc` : le texte entier de ce bloc, cité dans les messages à la place d'un mot isolé.
// `motsCoupes` : mots que le navigateur a passés à la ligne en leur milieu (overflow-wrap), relevés par la sonde.
export type BoiteTexte = { groupe: number; texte: string; bloc?: string; police: number; rects: Rect[]; coupes: Rect[]; motsCoupes?: string[] };
export type Cote = "gauche" | "droite" | "haut" | "bas";
export type Defaut =
  | { regle: "hors-cadre" | "coupe"; texte: string; cote: Cote; depassement: number }
  | { regle: "chevauchement"; texte: string; autre: string }
  | { regle: "mot-coupe"; texte: string; mot: string }
  | { regle: "sous-titres"; texte: string; depassement: number }
  // 9:16 seulement, simple avis : le texte passe sous l'interface d'un réseau (zones-reseaux.ts).
  | { regle: "zone-masquee"; texte: string; cote: Cote; reseaux: Reseau[] };
/** Un avis se montre, il ne fait jamais refuser une scène au modèle. */
export const estAvis = (d: Defaut) => d.regle === "zone-masquee";

// Formes mesurées en plus des textes : la pastille des sous-titres et les boîtes de contenu (carte, image, fond d'un
// bloc), pour voir une pastille qui mord sur le bas d'une carte même sans texte dessous (retour du checker, 9:16).
export type Formes = { pastilles: Rect[]; contenus: { texte: string; rect: Rect }[] };
// Une boîte qui couvre presque tout le cadre est un fond, pas un contenu.
const PLEIN_CADRE = 0.9;

// Préfixe des lignes de console écrites par la sonde.
export const PREFIXE_LINT = "MS_LINT:";
export const TOLERANCE = 2;
export const RECOUVREMENT = 0.15;

// La boîte d'une ligne compte la hauteur de ligne entière ; l'encre tient à peu près dans la taille de police, centrée.
function encre(r: Rect, police: number): Rect {
  if (!(police > 0) || r.h <= police) return r;
  return { x: r.x, y: r.y + (r.h - police) / 2, l: r.l, h: police };
}

// Plus grand dépassement de `r` hors de `c`, au-delà de la tolérance ; `garde` écarte les côtés à ne pas juger.
function depasse(r: Rect, c: Rect, garde: (cote: Cote) => boolean = () => true): { cote: Cote; depassement: number } | null {
  const ecarts: [Cote, number][] = [
    ["gauche", c.x - r.x],
    ["droite", r.x + r.l - (c.x + c.l)],
    ["haut", c.y - r.y],
    ["bas", r.y + r.h - (c.y + c.h)],
  ];
  let pire: { cote: Cote; depassement: number } | null = null;
  for (const [cote, e] of ecarts) {
    if (e > TOLERANCE && garde(cote) && (!pire || e > pire.depassement)) pire = { cote, depassement: Math.round(e) };
  }
  return pire;
}

const aire = (r: Rect) => Math.max(0, r.l) * Math.max(0, r.h);
function intersection(a: Rect, b: Rect): number {
  const l = Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return l > 0 && h > 0 ? l * h : 0;
}

const pire = <T extends { depassement: number }>(a: T | null, b: T | null) => (!a ? b : !b ? a : b.depassement > a.depassement ? b : a);

export function analyserBoites(boites: BoiteTexte[], cadre: { largeur: number; hauteur: number }, formes?: Formes): Defaut[] {
  const ecran: Rect = { x: 0, y: 0, l: cadre.largeur, h: cadre.hauteur };
  const textes = boites
    .filter((b) => b.texte.trim() && b.rects.some((r) => r.l > 0 && r.h > 0))
    .map((b) => ({ ...b, texte: (b.bloc?.trim() || b.texte).trim().replace(/\s+/g, " "), encres: b.rects.filter((r) => r.l > 0 && r.h > 0).map((r) => encre(r, b.police)) }));
  const defauts: Defaut[] = [];
  const vus = new Set<string>();
  const unique = (cle: string) => (vus.has(cle) ? false : (vus.add(cle), true));

  for (const b of textes) {
    let horsCadre: { cote: Cote; depassement: number } | null = null;
    let coupe: { cote: Cote; depassement: number } | null = null;
    for (const r of b.encres) {
      horsCadre = pire(horsCadre, depasse(r, ecran));
      for (const c of b.coupes) {
        // Un bord de conteneur posé sur le bord du cadre (ou au-delà) relève de la règle hors cadre.
        const interieur = (cote: Cote) =>
          cote === "gauche" ? c.x > TOLERANCE : cote === "haut" ? c.y > TOLERANCE
            : cote === "droite" ? c.x + c.l < cadre.largeur - TOLERANCE : c.y + c.h < cadre.hauteur - TOLERANCE;
        coupe = pire(coupe, depasse(r, c, interieur));
      }
    }
    if (horsCadre && unique(`h${b.groupe}`)) defauts.push({ regle: "hors-cadre", texte: b.texte, ...horsCadre });
    if (coupe && unique(`c${b.groupe}`)) defauts.push({ regle: "coupe", texte: b.texte, ...coupe });
    const mot = b.motsCoupes?.[0];
    if (mot && unique(`m${b.groupe}`)) defauts.push({ regle: "mot-coupe", texte: b.texte, mot });
  }

  for (let i = 0; i < textes.length; i++) {
    for (let j = i + 1; j < textes.length; j++) {
      const a = textes[i];
      const b = textes[j];
      if (a.groupe === b.groupe) continue;
      const recouvre = a.encres.some((ra) => b.encres.some((rb) => intersection(ra, rb) > RECOUVREMENT * Math.min(aire(ra), aire(rb))));
      const cle = `x${Math.min(a.groupe, b.groupe)}-${Math.max(a.groupe, b.groupe)}`;
      if (recouvre && unique(cle)) defauts.push({ regle: "chevauchement", texte: a.texte, autre: b.texte });
    }
  }
  // Pastille des sous-titres sur une boîte de contenu : la plus grande hauteur recouverte, une fois par image.
  let sousTitres: { texte: string; depassement: number; aire: number } | null = null;
  for (const p of formes?.pastilles ?? []) {
    for (const c of formes?.contenus ?? []) {
      const r = c.rect;
      if (r.l >= cadre.largeur * PLEIN_CADRE && r.h >= cadre.hauteur * PLEIN_CADRE) continue;
      const l = Math.min(r.x + r.l, p.x + p.l) - Math.max(r.x, p.x);
      const h = Math.min(r.y + r.h, p.y + p.h) - Math.max(r.y, p.y);
      if (l <= TOLERANCE || h <= TOLERANCE) continue;
      const d = Math.round(h);
      if (!sousTitres || d > sousTitres.depassement || (d === sousTitres.depassement && aire(r) > sousTitres.aire)) sousTitres = { texte: c.texte, depassement: d, aire: aire(r) };
    }
  }
  if (sousTitres) defauts.push({ regle: "sous-titres", texte: sousTitres.texte, depassement: sousTitres.depassement });
  if (estVertical(cadre)) {
    // Les nœuds d'un même bloc (une ligne animée mot à mot) sont jugés ensemble : un avis par bloc et par côté.
    const parBloc = new Map<string, { texte: string; cote: Bande["cote"]; reseaux: Set<Reseau> }>();
    for (const b of textes) for (const reseau of RESEAUX) for (const z of bandesDe(reseau)) {
      const zone = { x: z.x * cadre.largeur, y: z.y * cadre.hauteur, l: z.l * cadre.largeur, h: z.h * cadre.hauteur };
      if (!b.encres.some((r) => intersection(r, zone) > RECOUVREMENT * aire(r))) continue;
      const cle = `${b.groupe}${z.cote}`;
      if (!parBloc.has(cle)) parBloc.set(cle, { texte: b.texte, cote: z.cote, reseaux: new Set() });
      parBloc.get(cle)!.reseaux.add(reseau);
    }
    for (const x of parBloc.values()) defauts.push({ regle: "zone-masquee", texte: x.texte, cote: x.cote, reseaux: RESEAUX.filter((r) => x.reseaux.has(r)) });
  }
  return defauts;
}

// Image contrôlée de chaque scène : aux trois quarts, quand les textes sont posés et avant la transition de sortie.
export function imagesDeControle(f: { scenes: { duree: number }[] }, fps = FPS): number[] {
  let debut = 0;
  return f.scenes.map((s) => {
    const n = Math.round(s.duree * fps);
    const image = debut + Math.round(n * 0.75);
    debut += n - TRANSITION_IMAGES;
    return image;
  });
}

// Toutes les images contrôlées d'une scène. Une scène « points » montre ses points l'un après l'autre : chacun est
// contrôlé juste avant que le suivant le chasse (0,2 s avant), le dernier aux trois quarts comme les autres scènes.
// Avec des sous-titres, chaque carton est aussi contrôlé à son milieu (il peut chevaucher un texte du gabarit).
export function controlesParScene(f: { scenes: Scene[] | Pick<Scene, "type" | "duree" | "voix">[]; sousTitres?: boolean; format?: Format }, fps = FPS): number[][] {
  const fins = imagesDeControle(f, fps);
  const { largeur, hauteur } = dimensions(f.format ?? "16:9");
  const caracteresMax = parametresSousTitres(largeur > hauteur ? "paysage" : largeur === hauteur ? "carre" : hauteur / largeur > 1.5 ? "vertical" : "portrait", hauteur).caracteresMax;
  let debut = 0;
  return f.scenes.map((s, i) => {
    const images: number[] = [];
    const motsFacecam = s.type === "facecam" ? (s as Extract<Scene, { type: "facecam" }>).mots : [];
    const motsDits = s.voix?.mots?.length ? s.voix.mots : motsFacecam;
    if (f.sousTitres && motsDits.length) {
      const n = Math.round(s.duree * fps) - TRANSITION_IMAGES;
      const decalage = s.voix?.mots?.length ? 0.25 : 0;
      for (const c of lignesDeSousTitres(motsDits, { caracteresMax })) {
        const k = Math.round((decalage + (c.debut + c.fin) / 2) * fps);
        if (k > 0 && k < n) images.push(debut + k);
      }
    }
    if (s.type === "points") {
      const t = tempsDesPoints((s as Extract<Scene, { type: "points" }>).points);
      for (let k = 1; k < t.length; k++) images.push(debut + Math.round((t[k] - 0.2) * fps));
    }
    images.push(fins[i]);
    images.sort((a, b) => a - b);
    debut += Math.round(s.duree * fps) - TRANSITION_IMAGES;
    return images;
  });
}

const court = (t: string) => (t.length > 60 ? `${t.slice(0, 59)}…` : t);
const LIEU: Record<Cote, string> = { gauche: "à gauche", droite: "à droite", haut: "en haut", bas: "en bas" };

// Le défaut en une phrase, renvoyée telle quelle au modèle (storyboard, scène libre) ou montrée dans le studio.
export function decrireDefaut(scene: number, d: Defaut): string {
  if (d.regle === "zone-masquee") {
    const ou = d.cote === "haut" ? "l’en-tête" : d.cote === "droite" ? "les boutons" : "la légende";
    return `scène ${scene} : le texte « ${court(d.texte)} » passe sous ${ou} de ${d.reseaux.join(", ").replace(/, ([^,]+)$/, " et $1")}`;
  }
  if (d.regle === "chevauchement") return `scène ${scene} : le texte « ${court(d.texte)} » chevauche « ${court(d.autre)} », raccourcis l’un des deux`;
  if (d.regle === "mot-coupe") return `scène ${scene} : le mot « ${court(d.mot)} » est coupé en deux lignes dans « ${court(d.texte)} », raccourcis le texte ou choisis un mot plus court`;
  if (d.regle === "sous-titres") return `scène ${scene} : la pastille des sous-titres recouvre « ${court(d.texte)} » (${d.depassement} px), remonte-le au-dessus des sous-titres (scène libre : rien sous useZone().bas)`;
  if (d.regle === "hors-cadre") return `scène ${scene} : le texte « ${court(d.texte)} » sort du cadre ${LIEU[d.cote]} (${d.depassement} px), raccourcis-le`;
  return `scène ${scene} : le texte « ${court(d.texte)} » est coupé ${LIEU[d.cote]} par son cadre (${d.depassement} px), raccourcis-le`;
}

// Visibilité d'un texte pour la sonde : caché seulement si sa visibilité diffère de celle autour du film. Le rendu
// dans la page (@remotion/web-renderer) monte le film sous un conteneur « visibility: hidden », que tous les textes
// héritent ; sans cette comparaison, la sonde n'y voyait aucun texte (essai du 8/12).
export const cacheDansLeFilm = (visibilite: string, autour: string) => visibilite !== "visible" && visibilite !== autour;
