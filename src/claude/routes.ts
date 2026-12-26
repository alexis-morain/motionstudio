// Règles de chaque route, les mêmes pour le moteur et pour le service : modèles permis (le premier par défaut) et
// plafond de jetons de sortie. Le service les applique à la lettre ; le client ne peut ni changer de modèle hors de la
// liste ni demander plus de jetons.
import type { Route } from "../prompts";
import { ErreurClaude, type Niveau } from "./types";

// maxEntree : jetons d'entrée estimés au plus (texte et images), refusés avant tout appel. Mesuré le 8/12 sur ref-phase0 :
// storyboard 39 000 caractères (16 000 jetons estimés), scène libre 9 600 caractères avant les refus des essais.
// Besoins : vision (la route envoie des images), json (la réponse est un objet JSON : response_format quand le modèle le
// permet), code (la réponse porte du code TSX). contexte minimal d'un modèle = maxEntree + maxJetons (capacites.ts).
type Regles = { modeles: readonly Niveau[]; maxJetons: number; maxEntree: number; maxImages: number; vision: boolean; json: boolean; code: boolean };
export const REGLES_ROUTES: Record<Route, Regles> = {
  storyboard: { modeles: ["standard"], maxJetons: 8000, maxEntree: 40000, maxImages: 0, vision: false, json: true, code: false },
  retouche: { modeles: ["standard"], maxJetons: 3000, maxEntree: 15000, maxImages: 0, vision: false, json: true, code: false },
  libre: { modeles: ["standard", "fort"], maxJetons: 16000, maxEntree: 40000, maxImages: 0, vision: false, json: false, code: true }, // essais 1-2 standard, 3-4 fort (décision 1 du plan v3)
  relecture: { modeles: ["standard"], maxJetons: 1500, maxEntree: 30000, maxImages: 16, vision: true, json: true, code: false },
  doublage: { modeles: ["standard"], maxJetons: 8000, maxEntree: 30000, maxImages: 0, vision: false, json: true, code: false },
  charte: { modeles: ["standard"], maxJetons: 1500, maxEntree: 4000, maxImages: 0, vision: false, json: true, code: false },
  directions: { modeles: ["standard"], maxJetons: 2500, maxEntree: 4000, maxImages: 0, vision: false, json: true, code: false }, // trois styles : 1 070 à 1 250 jetons mesurés
  fiche: { modeles: ["standard"], maxJetons: 4000, maxEntree: 60000, maxImages: 30, vision: true, json: true, code: false },
  bibliotheque: { modeles: ["standard"], maxJetons: 3000, maxEntree: 20000, maxImages: 0, vision: false, json: true, code: false },
  post: { modeles: ["standard"], maxJetons: 1500, maxEntree: 10000, maxImages: 0, vision: false, json: true, code: false },
};

// Estimation prudente, avant l'appel : 1 jeton pour 2,5 caractères (le tokenizer des modèles 4.7 et suivants compte
// environ 30 % de jetons de plus que l'ancien), et 1 600 jetons par image (plafond d'une image redimensionnée par l'API).
export const JETONS_PAR_IMAGE = 1600;
export const estimerJetonsEntree = (prompt: string, images = 0) => Math.ceil(prompt.length / 2.5) + images * JETONS_PAR_IMAGE;

/** Modèle de l'appel : celui demandé s'il est permis pour la route, sinon erreur ; par défaut le premier. */
export function modeleDeLaRoute(route: Route, demande?: string): Niveau {
  const r = REGLES_ROUTES[route];
  if (!r) throw new ErreurClaude(`route Claude inconnue : ${route}`, { definitive: true, code: "route" });
  if (demande === undefined) return r.modeles[0];
  if (!(r.modeles as readonly string[]).includes(demande)) {
    throw new ErreurClaude(`modèle « ${demande} » non permis pour la route ${route} (${r.modeles.join(", ")})`, { definitive: true, code: "modele" });
  }
  return demande as Niveau;
}
