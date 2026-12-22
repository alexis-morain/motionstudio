// Branche « MCP » : le Claude du client (Claude Code, Claude Desktop) pilote le moteur par le serveur MCP. Le moteur
// ne contacte aucun Claude : l'outil MCP `consigne_claude` donne le prompt d'une route, le Claude du client écrit la
// réponse, `soumettre_reponse` la passe aux contrôles habituels par ce Claude « fourni ». Une réponse refusée arrête la
// boucle d'essais avec la raison, que l'outil renvoie au Claude du client pour qu'il corrige.
import type { DonneesRoutes, Route } from "../prompts";
import { ErreurClaude, type Claude } from "./types";

function raisonDuRefus(route: Route, donnees: DonneesRoutes[Route]): string {
  if (route === "libre") return (donnees as DonneesRoutes["libre"]).relance?.derniere ?? "";
  return String((donnees as { refus?: string }).refus ?? "");
}

export function claudeFourni(reponses: Partial<Record<Route, string>> = {}): Claude {
  const rendues = new Set<Route>();
  return {
    branche: "fournie",
    async appeler(route, donnees) {
      const texte = reponses[route];
      if (texte === undefined) {
        throw new ErreurClaude(`mode MCP : le moteur n'appelle pas Claude. Demande la consigne de la route « ${route} » (outil consigne_claude), écris la réponse, puis soumets-la (soumettre_reponse).`,
          { definitive: true, code: "mcp" });
      }
      if (rendues.has(route)) {
        throw new ErreurClaude(`réponse refusée : ${raisonDuRefus(route, donnees as DonneesRoutes[Route]) || "sans raison donnée"}. Corrige-la et soumets-la de nouveau.`,
          { definitive: true, code: "reponse-refusee" });
      }
      rendues.add(route);
      return { texte, modele: "client", jetons: { entree: 0, sortie: 0 }, cout: 0, fournisseur: "Claude du client (MCP)" };
    },
  };
}
