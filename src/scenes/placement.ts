// Placements des gabarits extraits en calculs purs, pour être testés sans rendu (tests/placement.test.ts).
import type { Cadre, Gabarit } from "./commun";

// Étiquettes des scènes site et mobile en format empilé. Elles se posaient sur le bas de la capture et cachaient son
// texte (test-exemple-2p : « passe » sous « Modifiable par vous »). Une zone calme mesurée sur la capture à l'étude ne
// tient pas : la capture recule, défile et (en 3D) pivote sous les étiquettes, et une page dense n'a souvent aucune zone
// vide de la taille d'une étiquette. Elles vont donc dans une bande sous la démonstration, que le gabarit réserve en
// raccourcissant le navigateur ou le téléphone. En 16:9, elles sont déjà dans la colonne du titre.
// Mesures de `Etiquette` (commun.tsx) : 32 px gras, marges 22 + 28, pastille 14 + écart 14. Taille compacte quand la
// bande normale laisserait trop peu de capture (1:1 et 4:5 sous-titrés : le bas libre remonte de 400 px).
export type TailleEtiquette = { taille: number; hauteur: number; ecart: number; base: number; padding: string };
export const ETIQUETTE: TailleEtiquette = { taille: 32, hauteur: 70, ecart: 14, base: 80, padding: "16px 28px 16px 22px" };
export const ETIQUETTE_COMPACTE: TailleEtiquette = { taille: 26, hauteur: 58, ecart: 10, base: 66, padding: "12px 22px 12px 18px" };
// Largeur prudente (0,62 em par caractère, plus large que la moyenne de Figtree gras ; la police est celle du film) :
// une rangée estimée trop large passe à la ligne, jamais l'inverse.
export const largeurEtiquette = (texte: string, t: TailleEtiquette = ETIQUETTE) => Math.ceil(t.base + [...texte].length * t.taille * 0.62);

export function rangeesEtiquettes(textes: string[], largeur: number, t: TailleEtiquette = ETIQUETTE): string[][] {
  const rangees: string[][] = [];
  let reste = 0;
  for (const x of textes) {
    const l = largeurEtiquette(x, t);
    if (rangees.length && l + t.ecart <= reste) { rangees[rangees.length - 1].push(x); reste -= l + t.ecart; }
    else { rangees.push([x]); reste = largeur - l; }
  }
  return rangees;
}

export const hauteurBande = (textes: string[], largeur: number, t: TailleEtiquette = ETIQUETTE) => {
  const n = rangeesEtiquettes(textes, largeur, t).length;
  return n ? n * t.hauteur + (n - 1) * t.ecart : 0;
};

// Écart entre la démonstration et la bande ; marge sous la bande (le travelling du fond agrandit de 3,5 % au plus).
const ECART_BANDE = 24;
const MARGE_BAS = 60;
// En dessous, la taille compacte ; planchers absolus de la vitre du navigateur et de la largeur du téléphone.
const VITRE_CONFORT = 260;
const TEL_CONFORT = 230;
const VITRE_MIN = 120;
const TEL_MIN = 120;

// Portable 3D de la scène site (Portable, appareils.tsx) : posé 30 px sous le haut de la démonstration, 80 % de sa
// largeur, écran à 0,625 de la largeur plus le socle à 0,028 ; 24 px de plus pour l'inclinaison.
const portableBas = (top: number, largeur: number) => top + 30 + largeur * 0.653 + 24;

export type PoseEtiquettes = { gabarit: Gabarit; haut: number; bande: number; taille: TailleEtiquette; portable: number };

// Bande des étiquettes sous la démonstration (navigateur ou portable 3D de la scène site, téléphone de la scène mobile).
export function poseEtiquettes(c: Cadre, g: Gabarit, textes: string[], pour: "site" | "mobile", troisD = false): PoseEtiquettes {
  const fin = (gg: Gabarit, portable: number) => ECART_BANDE + (pour === "mobile" ? gg.tel.top + gg.tel.width * 2.05
    : troisD ? portableBas(gg.demo.top, portable) : gg.demo.top + 46 + gg.demo.vitre);
  const portable0 = g.demo.width * 0.8;
  if (!c.vertical || !textes.length) return { gabarit: g, haut: fin(g, portable0), bande: hauteurBande(textes, c.utile), taille: ETIQUETTE, portable: portable0 };
  const essai = (t: TailleEtiquette) => {
    const bande = hauteurBande(textes, c.utile, t);
    const haut = Math.min(c.basLibre - 20, c.forme === "vertical" ? Math.floor(c.hauteur * 0.73) : c.hauteur - MARGE_BAS) - bande;
    const vitre = Math.max(VITRE_MIN, Math.min(g.demo.vitre, haut - ECART_BANDE - 46 - g.demo.top));
    const tel = Math.max(TEL_MIN, Math.min(g.tel.width, Math.floor((haut - ECART_BANDE - g.tel.top) / 2.05)));
    const portable = Math.max(VITRE_MIN * 1.6, Math.min(portable0, Math.floor((haut - ECART_BANDE - portableBas(g.demo.top, 0)) / 0.653)));
    const gabarit = pour === "site" ? { ...g, demo: { ...g.demo, vitre } }
      : { ...g, tel: { ...g.tel, width: tel, left: g.tel.left + (g.tel.width - tel) / 2 } };
    return { gabarit, haut: fin(gabarit, portable), bande, taille: t, portable };
  };
  const normale = essai(ETIQUETTE);
  const confort = pour === "mobile" ? normale.gabarit.tel.width >= TEL_CONFORT
    : troisD ? normale.portable >= portable0 * 0.6 : normale.gabarit.demo.vitre >= VITRE_CONFORT;
  return confort ? normale : essai(ETIQUETTE_COMPACTE);
}

type Demo = { left: number; top: number; width: number; vitre: number };

// Hauteur du navigateur de la scène vidéo : la vitre au plus, un enregistrement en 16:10 sinon.
export const hauteurEnregistrement = (d: Demo) => Math.min(d.vitre, Math.round(d.width / 1.6));

// Haut du navigateur de la scène vidéo. En vertical, l'enregistrement (paysage) est moins haut que la zone de démo :
// centré dedans, pas collé sous le titre (28157b8). En 16:9, position du gabarit paysage.
export const hautEnregistrement = (c: Cadre, d: Demo) =>
  c.vertical ? d.top + Math.max(0, Math.round((d.vitre - hauteurEnregistrement(d)) / 2)) : 170;

// Masque de Lettres, en em : il laisse place aux jambages des polices à grands descendants (Cormorant…), et la marge
// négative rend la place pour que la mise en page reste celle d'un masque de 0,1 em (6179607).
export const MASQUE_LETTRES = { paddingBottom: 0.25, marginBottom: -0.15 };

// Zone des graphiques et des étapes dans les formats empilés (le paysage a sa propre disposition).
export const ZONES_EMPILEES = { portrait: { y: 400, h: 840 }, carre: { y: 270, h: 720 }, vertical: { y: 560, h: 1080 } } as const;

// Colonne des étapes en format empilé (premier usage, défaut 8 : le tiers bas restait vide). Le pas entre deux étapes
// grandit jusqu'à remplir la zone, borné pour garder les étapes liées, et la colonne est centrée dans la zone. Le bas de
// la zone s'arrête au-dessus des sous-titres (basLibre) et, en 9:16, hors des 27 % du bas (légende de TikTok, zones-reseaux.ts).
export function colonneEtapes(c: Cadre, n: number, avecDetail: boolean) {
  const forme = c.forme === "paysage" ? "portrait" : c.forme;
  const z = ZONES_EMPILEES[forme];
  const rond = forme === "carre" ? 84 : 100;
  const zoneHaut = z.y + (forme === "vertical" ? 40 : 0);
  const zoneBas = Math.min(z.y + z.h, c.basLibre - 20, forme === "vertical" ? Math.floor(c.hauteur * 0.73) : Infinity);
  const queue = avecDetail ? 50 : 0; // détail sous le titre de la dernière étape
  const pasMax = forme === "vertical" ? 300 : forme === "portrait" ? 260 : 220;
  const pas = n > 1 ? Math.max(rond + 20, Math.min(pasMax, (zoneBas - zoneHaut - rond - queue) / (n - 1))) : 0;
  const hauteur = (n - 1) * pas + rond + queue;
  const haut = Math.round(zoneHaut + Math.max(0, (zoneBas - zoneHaut - hauteur) / 2));
  return { haut, pas, rond, zoneHaut, zoneBas };
}

// Zone sûre des scènes libres (`useZone` du kit) : marges du cadre, et un bas qui reste au-dessus des sous-titres
// (basLibre) et, en 9:16, hors des 18 % du bas (interface des réseaux), comme les gabarits. La scène libre du film
// test-libre-mesure posait ses cartes sous la pastille : la zone d'avant descendait jusqu'à 90 px du bas.
export function zoneSure(c: Cadre) {
  const top = c.forme === "vertical" ? 160 : 90;
  const bas = Math.min(c.hauteur - top, c.basLibre - 20, c.forme === "vertical" ? Math.floor(c.hauteur * 0.82) : Infinity);
  return { left: c.marge, top, largeur: c.utile, hauteur: bas - top, bas, forme: c.forme, vertical: c.vertical };
}
