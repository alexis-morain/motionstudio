// Lecture sûre des mesures de la sonde de mise en page (finitions web) : messages venus du cadre de rendu isolé, où
// tourne le code des scènes libres. Sans dépendance lourde à l'exécution (types, et zones-reseaux.ts qui n'importe rien) : le protocole du cadre, lu aussi
// par la configuration de Vite (CSP), l'importe.
import type { Cote, Defaut } from "./mise-en-page";
import { RESEAUX } from "./zones-reseaux";

// Ce que la sonde écrit pour une image : ses défauts, ou l'erreur qui l'a empêchée de mesurer.
export type LigneLint = { image: number; defauts: Defaut[]; erreur?: string };

const COTES = new Set<Cote>(["gauche", "droite", "haut", "bas"]);
const TEXTE_MAX = 300;
const chaine = (x: unknown): x is string => typeof x === "string";
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const court = (t: string) => t.slice(0, TEXTE_MAX);

/** Un défaut tel que la sonde l'écrit, réduit à ses champs ; null s'il ne ressemble à aucune règle. */
export function lireDefaut(x: unknown): Defaut | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Record<string, unknown>;
  if (!chaine(d.texte)) return null;
  const texte = court(d.texte);
  if ((d.regle === "hors-cadre" || d.regle === "coupe") && COTES.has(d.cote as Cote) && nombre(d.depassement)) {
    return { regle: d.regle, texte, cote: d.cote as Cote, depassement: Math.round(d.depassement) };
  }
  if (d.regle === "chevauchement" && chaine(d.autre)) return { regle: "chevauchement", texte, autre: court(d.autre) };
  if (d.regle === "mot-coupe" && chaine(d.mot)) return { regle: "mot-coupe", texte, mot: court(d.mot) };
  if (d.regle === "sous-titres" && nombre(d.depassement)) return { regle: "sous-titres", texte, depassement: Math.round(d.depassement) };
  if (d.regle === "zone-masquee" && COTES.has(d.cote as Cote) && Array.isArray(d.reseaux)) {
    const reseaux = RESEAUX.filter((r) => (d.reseaux as unknown[]).includes(r));
    if (reseaux.length) return { regle: "zone-masquee", texte, cote: d.cote as Cote, reseaux };
  }
  return null;
}

export const DEFAUTS_MAX = 40;
/** Mesure d'une image : numéro, défauts (40 au plus, inconnus écartés), erreur tronquée. */
export function lireLigneLint(x: unknown): LigneLint | null {
  if (!x || typeof x !== "object") return null;
  const m = x as Record<string, unknown>;
  if (!Number.isInteger(m.image) || (m.image as number) < 0) return null;
  const defauts = (Array.isArray(m.defauts) ? m.defauts : []).slice(0, DEFAUTS_MAX).map(lireDefaut).filter((d): d is Defaut => !!d);
  return { image: m.image as number, defauts, ...(chaine(m.erreur) ? { erreur: m.erreur.slice(0, 400) } : {}) };
}
