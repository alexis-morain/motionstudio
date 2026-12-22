import { registerRoot } from "remotion";
import { PREFIXE_LIBRE } from "./libre/prefixe";
import { Racine } from "./Root";

// Bac à sable (lot 0.4) : toute ressource ou connexion refusée par la politique de sécurité de la page est rapportée
// comme une erreur de scène libre (seules elles peuvent en provoquer), pour l'aperçu, le rendu et la boucle d'écriture.
if (typeof document !== "undefined") {
  document.addEventListener("securitypolicyviolation", (e) => {
    const cible = e.blockedURI === "inline" || e.blockedURI === "eval" || !e.blockedURI ? `code ${e.blockedURI || "en ligne"}` : e.blockedURI;
    console.log(PREFIXE_LIBRE + JSON.stringify({ erreur: `bloqué par le bac à sable (${e.effectiveDirective}) : ${cible.slice(0, 200)} ; une scène n'a ni réseau, ni fichier, ni script en ligne` }));
  });
}

registerRoot(Racine);
