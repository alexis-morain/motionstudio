// Prix des modèles Claude : un seul fichier daté (prix.json), lu par le moteur et par le service.
import PRIX from "./prix.json";
import type { Jetons, Niveau } from "./types";

type Tarif = { entree: number; ecritureCache: number; lectureCache: number; sortie: number };
// Palier : quand le prompt (entrée, lecture et écriture de cache) dépasse `auDela` jetons, toute la requête prend ces prix.
type Modele = Tarif & { paliers?: (Tarif & { auDela: number })[] };
const MODELES = PRIX.modeles as Record<string, Modele>;

export const DATE_PRIX = PRIX.date;
export const SOURCE_PRIX = PRIX.source;

export function identifiantModele(m: Niveau | string): string {
  return (PRIX.alias as Record<string, string>)[m] ?? m;
}

export const prixConnu = (modele: string): boolean => identifiantModele(modele) in MODELES;

/** Coût en USD d'un appel, d'après les jetons comptés par l'API. */
export function coutDe(modele: string, j: Jetons): number {
  const m = MODELES[identifiantModele(modele)];
  if (!m) throw new Error(`pas de prix pour le modèle « ${modele} » dans src/claude/prix.json (${PRIX.date}) : l'ajouter d'après ${PRIX.source}`);
  const prompt = j.entree + (j.cacheLecture ?? 0) + (j.cacheEcriture ?? 0);
  const t: Tarif = (m.paliers ?? []).filter((p) => prompt > p.auDela).sort((a, b) => b.auDela - a.auDela)[0] ?? m;
  return (j.entree * t.entree + j.sortie * t.sortie + (j.cacheLecture ?? 0) * t.lectureCache + (j.cacheEcriture ?? 0) * t.ecritureCache) / 1e6;
}
