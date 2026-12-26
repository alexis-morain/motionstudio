// Ce qui est sous le pointeur dans l'aperçu (lot B3) : lecture du DOM du film, puis `champVise`.
import type { Film } from "../../src/film/schema";
import { champVise, scenesAImage, type ChampVise } from "./clic-apercu";

export type Vise = { scene: number; champ: ChampVise; cadre: { x: number; y: number; l: number; h: number } };

const MARGE = 6;
const ETAGES = 8; // au-delà, un bloc réunit plusieurs textes

// Les points d'une scène se remplacent sans quitter la page : un texte devenu transparent n'est plus sous le pointeur.
function visible(el: Element, racine: Element): boolean {
  let o = 1;
  for (let e: Element | null = el; e && e !== racine; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
  return o > 0.1;
}

// Boîte du texte lui-même : un titre court ne réagit pas sur toute la largeur de sa colonne.
function boiteTexte(el: Element): DOMRect | null {
  const marche = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  while (marche.nextNode()) {
    const r = document.createRange();
    r.selectNodeContents(marche.currentNode);
    for (const b of r.getClientRects()) {
      if (!b.width || !b.height) continue;
      x1 = Math.min(x1, b.left); y1 = Math.min(y1, b.top); x2 = Math.max(x2, b.right); y2 = Math.max(y2, b.bottom);
    }
  }
  return x2 > x1 ? new DOMRect(x1, y1, x2 - x1, y2 - y1) : null;
}
const dedans = (r: DOMRect, x: number, y: number) => x >= r.left - MARGE && x <= r.right + MARGE && y >= r.top - MARGE && y <= r.bottom + MARGE;

export function viser(f: Film, image: number, racine: Element, x: number, y: number): Vise | null {
  const textes: { t: string; el: Element }[] = [];
  const images: HTMLImageElement[] = [];
  const vus = new Set<Element>();
  for (const el of document.elementsFromPoint(x, y)) {
    if (!racine.contains(el) || !visible(el, racine)) continue;
    if (el instanceof HTMLImageElement) { images.push(el); continue; }
    let e: Element | null = el;
    for (let k = 0; k < ETAGES && e && e !== racine && !vus.has(e); k++, e = e.parentElement) {
      vus.add(e);
      const t = e.textContent ?? "";
      if (t.length > 1000) break;
      const b = t.trim() ? boiteTexte(e) : null;
      if (b && dedans(b, x, y)) textes.push({ t, el: e });
    }
  }
  const vu = { textes: textes.map((c) => c.t), images: images.map((i) => i.src) };
  for (const scene of scenesAImage(f, image)) {
    const champ = f.scenes[scene] && champVise(f.scenes[scene], vu);
    if (!champ) continue;
    const el = champ.rang >= 0 ? textes[champ.rang].el : images.find((i) => decodeURI(i.src).includes(champ.valeur));
    const b = el && (champ.rang >= 0 ? boiteTexte(el) : el.getBoundingClientRect());
    if (b) return { scene, champ, cadre: { x: b.left, y: b.top, l: b.width, h: b.height } };
  }
  return null;
}
