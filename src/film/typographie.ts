// Typographie française à l'affichage : espace fine insécable avant « ? ! : ; » et à l'intérieur des guillemets,
// pour qu'un signe ne parte jamais seul à la ligne. Appliquée par le film au moment d'afficher, jamais aux textes
// stockés (les contrôles comparent ceux-ci mot pour mot au site).
import type { Scene } from "./schema";

const FINE = " ";

// Adresse (domaine, lien) : le navigateur la couperait à son trait d'union (« link.morain.fr/rdv- » puis « site »).
// Un gluon sans chasse (U+2060) après chaque trait d'union l'en empêche ; les mots composés ordinaires restent sécables.
const GLUON = "\u2060";
const ADRESSE = /[^\s]*[a-z0-9]\.[a-z]{2,}(?:[/:?#][^\s]*)?/gi;

export function insecables(texte: string): string {
  return texte.replace(/[   ]+([?!:;»])/g, `${FINE}$1`).replace(/«[   ]+/g, `«${FINE}`)
    .replace(ADRESSE, (a) => a.replace(/-(?!\u2060)/g, `-${GLUON}`));
}

// Champs qui ne s'affichent pas tels quels : fichiers, code, consignes, voix (les sous-titres ont leurs propres mots).
const INTACTS = new Set(["type", "fichier", "capture", "desktop", "mobile", "image", "chemin", "insert", "code", "intention", "voix", "mots", "clics", "repli", "transition", "sfx", "forme", "unite", "icone"]);

function parcourir(v: unknown): unknown {
  if (typeof v === "string") return insecables(v);
  if (Array.isArray(v)) return v.map(parcourir);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, INTACTS.has(k) ? x : parcourir(x)]));
  return v;
}

export function insecablesScene<S extends Scene>(s: S): S {
  return parcourir(s) as S;
}

// Mots d'un texte, coupés aux seules espaces ordinaires : « choisir ? » (espace fine) reste un seul mot.
// `\s` de JavaScript englobe les espaces insécables, d'où cette fonction partout où l'on découpe un texte affiché.
export function decouperMots(texte: string): string[] {
  return texte.split(/[ \t\n\r]+/).filter(Boolean);
}
