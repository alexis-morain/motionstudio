// Fiche d'un rendu (rendu.json). `secondesDeCalcul` : temps de calcul du rendu, et non durée du film. Les fiches
// écrites avant ce nom portent `secondes` : elles sont lues sous le nouveau nom.
import { existsSync, readFileSync } from "node:fs";

export type FicheRendu = { secondesDeCalcul?: string; [cle: string]: unknown };

export function normaliserFicheRendu(brut: Record<string, unknown>): FicheRendu {
  const { secondes, ...reste } = brut;
  return reste.secondesDeCalcul === undefined && secondes !== undefined ? { ...reste, secondesDeCalcul: String(secondes) } : reste;
}

export function lireFicheRendu(chemin: string): FicheRendu | null {
  return existsSync(chemin) ? normaliserFicheRendu(JSON.parse(readFileSync(chemin, "utf8"))) : null;
}
