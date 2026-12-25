// Annuler et rétablir dans l'éditeur (24/12) : logique pure, sans React. On garde les états du storyboard, pas les
// gestes : chaque changement empile l'état d'avant. Une suite de changements rapprochés (curseur glissé, bord d'une
// scène tiré, phrase tapée) ne compte que pour un seul pas. L'annulation d'une demande au modèle d'IA reste à part
// (« Annuler la dernière modification », sur le disque) : un storyboard réécrit par le moteur vide cet historique.
export type Historique<T> = { passe: T[]; futur: T[]; dernier: number };

export const PAS_MAX = 100;
/** En dessous de ce délai entre deux changements, ils font un même pas. */
export const MEME_GESTE_MS = 500;

export const historiqueVide = <T>(): Historique<T> => ({ passe: [], futur: [], dernier: -Infinity });

/** Un changement : `avant` est l'état quitté. */
export function noter<T>(h: Historique<T>, avant: T, maintenant: number): Historique<T> {
  const memeGeste = h.passe.length > 0 && h.futur.length === 0 && maintenant - h.dernier < MEME_GESTE_MS;
  return { passe: memeGeste ? h.passe : [...h.passe, avant].slice(-PAS_MAX), futur: [], dernier: maintenant };
}

/** Revient d'un pas ; null s'il n'y a rien à annuler. Le changement suivant ouvre toujours un nouveau pas. */
export function annuler<T>(h: Historique<T>, actuel: T): { h: Historique<T>; etat: T } | null {
  if (!h.passe.length) return null;
  return { h: { passe: h.passe.slice(0, -1), futur: [actuel, ...h.futur], dernier: -Infinity }, etat: h.passe.at(-1) as T };
}

export function retablir<T>(h: Historique<T>, actuel: T): { h: Historique<T>; etat: T } | null {
  if (!h.futur.length) return null;
  return { h: { passe: [...h.passe, actuel], futur: h.futur.slice(1), dernier: -Infinity }, etat: h.futur[0] };
}

type Cible = { tagName?: string; type?: string; isContentEditable?: boolean } | null;
const SANS_TEXTE = ["range", "checkbox", "radio", "color", "file", "button", "submit"];
/** Un champ de texte garde son annulation à lui et ses espaces. */
export const champDeTexte = (c: Cible): boolean =>
  !!c && (c.isContentEditable === true || c.tagName === "TEXTAREA" || (c.tagName === "INPUT" && !SANS_TEXTE.includes(c.type ?? "text")));

export type Raccourci = "enregistrer" | "annuler" | "retablir" | "lecture" | null;
/** Ce que la touche demande à l'éditeur ; null si elle n'est pas pour lui. */
export function raccourci(e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey?: boolean }, cible: Cible): Raccourci {
  const cmd = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (cmd && !e.altKey && k === "s") return "enregistrer";
  if (champDeTexte(cible)) return null;
  if (cmd && !e.altKey && k === "z") return e.shiftKey ? "retablir" : "annuler";
  if (cmd && !e.altKey && !e.shiftKey && k === "y") return "retablir";
  // Espace garde son sens sur un bouton, une liste, un lien ou un curseur qui a le focus.
  if (e.key === " " && !cmd && !e.altKey && !["BUTTON", "SELECT", "INPUT", "A", "SUMMARY", "VIDEO"].includes(cible?.tagName ?? "")) return "lecture";
  return null;
}
