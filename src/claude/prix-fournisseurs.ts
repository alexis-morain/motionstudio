// Coût d'un appel chez un fournisseur autre qu'Anthropic (prix.json). Ordre : coût renvoyé par l'API (OpenRouter,
// usage.cost), sinon la table datée (prix-fournisseurs.json), sinon le prix lu dans sa liste de modèles (OpenRouter), sinon 0 pour le local, sinon INCONNU : cout vaut 0 mais
// `connu` est faux, et couts.json le dit (coutConnu: false) au lieu de compter 0.
import PRIX from "./prix-fournisseurs.json";
import { fournisseurDe } from "./fournisseurs";
import type { Jetons } from "./types";

type Tarif = { entree: number; sortie: number; lectureCache?: number };
const TABLE = PRIX.fournisseurs as Record<string, { source: string; modeles: Record<string, Tarif> }>;

export const DATE_PRIX_FOURNISSEURS = PRIX.date;
export const sourcePrix = (fournisseur: string): string | undefined => TABLE[fournisseur]?.source;

export function coutFournisseur(fournisseur: string, modele: string, j: Jetons, coutApi?: number, prix?: Tarif): { cout: number; connu: boolean } {
  if (typeof coutApi === "number" && Number.isFinite(coutApi) && coutApi >= 0) return { cout: coutApi, connu: true };
  const t = TABLE[fournisseur]?.modeles[modele] ?? prix;
  if (t) {
    const cout = (j.entree * t.entree + (j.cacheLecture ?? 0) * (t.lectureCache ?? t.entree) + j.sortie * t.sortie) / 1e6;
    return { cout, connu: true };
  }
  if (fournisseurDe(fournisseur)?.local) return { cout: 0, connu: true };
  return { cout: 0, connu: false };
}
