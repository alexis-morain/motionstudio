// Lexique de prononciation, fonctions pures (lot W6 : aussi dans le navigateur). Voir prononciation.ts.
import { preferences } from "../preferences-commun";

export type Lexique = [string, string][];

export function lireLexique(texte: string): Lexique {
  return texte.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => { const k = l.indexOf("="); return [l.slice(0, k).trim(), l.slice(k + 1).trim()] as [string, string]; })
    .filter(([mot, lu]) => mot && lu);
}

/** Les prononciations de l'utilisateur d'abord ; elles remplacent celles fournies pour le même mot. */
export function avecPrononciations(fournies: Lexique): Lexique {
  const siennes = preferences().prononciations ?? [];
  const mots = new Set(siennes.map(([m]) => m.toLowerCase()));
  return [...siennes, ...fournies.filter(([m]) => !mots.has(m.toLowerCase()))];
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function appliquerLexique(texte: string, lexique: Lexique): string {
  let r = texte;
  for (const [mot, lu] of lexique) r = r.replace(new RegExp(`(?<![\\p{L}\\p{N}])${echapper(mot)}(?![\\p{L}\\p{N}])`, "giu"), lu);
  return r;
}
