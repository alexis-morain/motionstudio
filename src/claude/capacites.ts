// Ce qu'un modèle permet pour une route, vérifié AVANT l'appel (lot F1). Un modèle qui ne sait pas faire ce que la route
// demande est refusé tout de suite, en erreur définitive : jamais quatre essais pour le découvrir. Un champ inconnu du
// profil ne refuse rien : on tente, et l'erreur de l'API est rendue lisible.
import type { Route } from "../prompts";
import { fournisseurDe, type ProfilModele } from "./fournisseurs";
import { REGLES_ROUTES } from "./routes";
import { ErreurClaude, type Capacite } from "./types";

const refus = (message: string): Capacite => ({ statut: "refus", erreur: new ErreurClaude(message, { definitive: true, code: "capacite" }) });

export const AVERTISSEMENT_CODE_LOCAL = "les petits modèles locaux réussissent rarement les scènes libres : une scène de la bibliothèque ou un gabarit est plus sûr";
export const AVERTISSEMENT_CODE_INCONNU = "ce modèle n'est pas connu pour écrire du code de scène, une scène libre peut échouer : une scène de la bibliothèque ou un gabarit est plus sûr";

/**
 * Faut-il prévenir avant une scène libre ? « local » : modèle sur la machine de l'utilisateur (sauf s'il déclare qu'il sait
 * écrire du code) ; « inconnu » : capacité code non connue. null : rien à dire. Jamais un refus : on tente.
 */
export function avertissementCode(fournisseur: string | undefined, profil: ProfilModele): "local" | "inconnu" | null {
  if (profil.code === true) return null;
  return fournisseurDe(fournisseur ?? "")?.local ? "local" : "inconnu";
}
export const texteAvertissementCode = (a: "local" | "inconnu"): string => (a === "local" ? AVERTISSEMENT_CODE_LOCAL : AVERTISSEMENT_CODE_INCONNU);

export function verifierCapacites(route: Route, profil: ProfilModele, modele: string, fournisseur?: string): Capacite {
  const r = REGLES_ROUTES[route];
  if (r.vision && profil.vision === false) {
    // La relecture visuelle est un contrôle en plus : on la saute. La fiche de référence n'a rien sans les images.
    if (route === "relecture") return { statut: "sauter", modele, raison: `le modèle ${modele} ne lit pas les images` };
    return refus(`le modèle ${modele} ne lit pas les images, et la route « ${route} » en a besoin : choisis un modèle avec vision (MS_MODELE_STANDARD)`);
  }
  const contexte = r.maxEntree + r.maxJetons;
  if (profil.contexte !== undefined && profil.contexte < contexte) {
    const aide = fournisseur === "ollama" ? ` Pour Ollama, monte le contexte : OLLAMA_CONTEXT_LENGTH=${contexte} (ou plus), puis relance le serveur.` : "";
    return refus(`le modèle ${modele} a un contexte de ${profil.contexte} jetons, la route « ${route} » en demande ${contexte} (entrée ${r.maxEntree} + sortie ${r.maxJetons}).${aide}`);
  }
  let maxJetons = r.maxJetons;
  if (profil.sortieMax !== undefined && profil.sortieMax < maxJetons) {
    if (profil.sortieMax * 2 < maxJetons) {
      return refus(`le modèle ${modele} sort au plus ${profil.sortieMax} jetons, la route « ${route} » en demande jusqu'à ${maxJetons} : choisis un modèle à sortie plus longue`);
    }
    maxJetons = profil.sortieMax;
  }
  const a = r.code ? avertissementCode(fournisseur, profil) : null;
  return { statut: "ok", maxJetons, ...(a ? { avertissement: texteAvertissementCode(a) } : {}) };
}
