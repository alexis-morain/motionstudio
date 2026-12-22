// Règle du rendu vue par le moteur Bun : filigrane, qualité, refus, lots et marques. Projet libre : la décision est
// toujours « sans limite » (src/forfait/decision.ts), il ne reste ni jeton, ni appareil, ni horloge à lire.
// Appelé par tous les rendus qui livrent un fichier : rendu serveur (src/rendu/rendre.ts), rendu web piloté
// (src/rendu/rendre-web.ts), exports (src/rendu/exporter.ts).
import { dureeFilmImages, FPS, type Film } from "../film/schema";
import type { Qualite } from "../rendu/qualite";
import { appliquerForfait, decisionForfait, verifierDemandesLocales, type ContexteForfait } from "./decision";

/** Contexte du moteur : sans effet dans le projet libre. */
export const contexteDuMoteur = (): ContexteForfait => ({});

export class ErreurForfait extends Error {
  constructor(readonly refus: string[]) { super(`refusé par le forfait : ${refus.join(" ; ")}`); }
}

// Ce que le rendu note dans rendu.json : la qualité rendue, le filigrane, le forfait et la raison de la décision.
export type RegleRendu = { filigrane: boolean; qualite: Qualite; forfait: string; raison: string; notes: string[] };

/** Règle d'un rendu ; lève ErreurForfait si le forfait refuse le format, la durée ou la qualité maximale. */
export async function regleDuRendu(film: Pick<Film, "format" | "scenes">, qualite: Qualite, o: { captureHtml?: boolean; contexte?: ContexteForfait } = {}): Promise<RegleRendu> {
  const d = await decisionForfait(o.contexte ?? contexteDuMoteur());
  const a = appliquerForfait(d.limites, { format: film.format, qualite, duree: dureeFilmImages(film as Film) / FPS, captureHtml: o.captureHtml });
  if (a.refus.length) throw new ErreurForfait(a.refus);
  return { filigrane: d.filigrane, qualite: a.qualite, forfait: d.limites.forfait, raison: d.raison, notes: a.notes };
}

/** Lots et marques : refus en clair avant de lancer le travail (forfait lu comme pour un rendu). */
export async function verifierTravail(demande: { lot?: boolean; marques?: number }, contexte?: ContexteForfait): Promise<void> {
  const d = await decisionForfait(contexte ?? contexteDuMoteur());
  const refus = verifierDemandesLocales(d.limites, demande);
  if (refus.length) throw new ErreurForfait(refus);
}
