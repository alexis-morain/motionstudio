// Règles de chaque route, les mêmes pour le moteur et pour le service : modèles permis (le premier par défaut) et
// plafond de jetons de sortie. Le service les applique à la lettre ; le client ne peut ni changer de modèle hors de la
// liste ni demander plus de jetons.
import type { Route } from "../prompts";
import { ErreurClaude, type ModeleCourt } from "./types";

// maxEntree : jetons d'entrée estimés au plus (texte et images), refusés avant tout appel. Mesuré le 8/12 sur ref-phase0 :
// storyboard 39 000 caractères (16 000 jetons estimés), scène libre 9 600 caractères avant les refus des essais.
export const REGLES_ROUTES: Record<Route, { modeles: readonly ModeleCourt[]; maxJetons: number; maxEntree: number; maxImages: number }> = {
  storyboard: { modeles: ["sonnet"], maxJetons: 8000, maxEntree: 40000, maxImages: 0 },
  retouche: { modeles: ["sonnet"], maxJetons: 3000, maxEntree: 15000, maxImages: 0 },
  libre: { modeles: ["sonnet", "opus"], maxJetons: 16000, maxEntree: 40000, maxImages: 0 }, // essais 1-2 Sonnet, 3-4 Opus (décision 1 du plan v3)
  relecture: { modeles: ["sonnet"], maxJetons: 1500, maxEntree: 30000, maxImages: 16 },
  doublage: { modeles: ["sonnet"], maxJetons: 8000, maxEntree: 30000, maxImages: 0 },
  charte: { modeles: ["sonnet"], maxJetons: 1500, maxEntree: 4000, maxImages: 0 },
  fiche: { modeles: ["sonnet"], maxJetons: 4000, maxEntree: 60000, maxImages: 30 },
  bibliotheque: { modeles: ["sonnet"], maxJetons: 3000, maxEntree: 20000, maxImages: 0 },
};

// Estimation prudente, avant l'appel : 1 jeton pour 2,5 caractères (le tokenizer des modèles 4.7 et suivants compte
// environ 30 % de jetons de plus que l'ancien), et 1 600 jetons par image (plafond d'une image redimensionnée par l'API).
export const JETONS_PAR_IMAGE = 1600;
export const estimerJetonsEntree = (prompt: string, images = 0) => Math.ceil(prompt.length / 2.5) + images * JETONS_PAR_IMAGE;

/** Modèle de l'appel : celui demandé s'il est permis pour la route, sinon erreur ; par défaut le premier. */
export function modeleDeLaRoute(route: Route, demande?: string): ModeleCourt {
  const r = REGLES_ROUTES[route];
  if (!r) throw new ErreurClaude(`route Claude inconnue : ${route}`, { definitive: true, code: "route" });
  if (demande === undefined) return r.modeles[0];
  if (!(r.modeles as readonly string[]).includes(demande)) {
    throw new ErreurClaude(`modèle « ${demande} » non permis pour la route ${route} (${r.modeles.join(", ")})`, { definitive: true, code: "modele" });
  }
  return demande as ModeleCourt;
}
