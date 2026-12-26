// Clic sur un élément de l'aperçu (lot B3) : logique pure. Les gabarits ne portent aucun repère : le champ est retrouvé
// par ce qui est affiché (texte du bloc, fichier de l'image), donc une scène ajoutée plus tard marche sans rien faire.
import { FPS, TRANSITION_IMAGES, type Scene } from "../../src/film/schema";

/** `rang` : lequel des textes proposés a répondu (-1 pour une image). */
export type ChampVise = { chemin: string; valeur: string; rang: number };
/** Ce qu'il y a sous le pointeur, du plus proche au plus large : textes des blocs, adresses des images. */
export type SousPointeur = { textes: string[]; images: string[] };

const IMAGES = new Set(["capture", "desktop", "mobile", "image", "insert", "fichier"]);
// Ni affichés tels quels, ni modifiables ici ; la voix est traitée à part (ses sous-titres n'en montrent qu'un bout).
const IGNORES = new Set(["type", "intention", "code", "props", "voix", "mots", "clics", "reperes", "repli", "transition", "fond", "sfx", "forme", "unite", "icone", "motCle"]);

type Feuille = { chemin: string; valeur: string; image: boolean };
function feuilles(v: unknown, chemin = "", image = false): Feuille[] {
  if (typeof v === "string") return v.trim() ? [{ chemin, valeur: v, image }] : [];
  if (!v || typeof v !== "object") return [];
  return Object.entries(v).flatMap(([k, x]) => (IGNORES.has(k) ? [] : feuilles(x, chemin ? `${chemin}.${k}` : k, IMAGES.has(k))));
}

const nu = (t: string) => t.replace(/[\s\u2060]+/g, "");

export function champVise(s: Scene, vu: SousPointeur): ChampVise | null {
  if (s.type === "libre") return null; // dessinée dans son cadre isolé : la page n'y lit rien
  const champs = feuilles(s);
  const textes = vu.textes.map(nu);
  for (const [rang, t] of textes.entries()) {
    const c = t && champs.find((x) => !x.image && nu(x.valeur) === t);
    if (c) return { chemin: c.chemin, valeur: c.valeur, rang };
  }
  if (s.type === "chiffre") { // compté image par image : le nombre affiché n'est pas encore la valeur
    const rang = textes.findIndex((t) => /^\d+$/.test(t));
    if (rang >= 0) return { chemin: "valeur", valeur: s.valeur, rang };
  }
  const voix = s.voix?.texte;
  if (voix) {
    const rang = textes.map((t) => t.length >= 3 && nu(voix).includes(t)).lastIndexOf(true); // le carton entier, pas un mot
    if (rang >= 0) return { chemin: "voix.texte", valeur: voix, rang };
  }
  for (const adresse of vu.images) {
    const c = champs.find((x) => x.image && decodeURI(adresse).split("?")[0].endsWith(`/${x.valeur}`));
    if (c) return { chemin: c.chemin, valeur: c.valeur, rang: -1 };
  }
  return null;
}

/** Scènes visibles à une image du film, celle du dessus d'abord (deux pendant une transition). */
export function scenesAImage(f: { scenes: { duree: number }[] }, image: number): number[] {
  const r: number[] = [];
  let debut = 0;
  f.scenes.forEach((s, i) => {
    const n = Math.round(s.duree * FPS);
    if (image >= debut && image < debut + n) r.unshift(i);
    debut += n - TRANSITION_IMAGES;
  });
  return r;
}

const CITATION_MAX = 60;
/** Début de la demande de modification : ce qui a été cliqué, cité. */
export function amorce(c: ChampVise, t: { texte: (v: string) => string; image: string }): string {
  if (c.rang < 0) return t.image;
  return t.texte(c.valeur.length > CITATION_MAX ? `${c.valeur.slice(0, CITATION_MAX - 1).trimEnd()}…` : c.valeur);
}
