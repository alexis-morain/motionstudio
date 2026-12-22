// Outils réels de la boucle d'écriture : la branche Claude du projet (locale, Worker, clé personnelle, MCP), l'aperçu
// Remotion et la relecture visuelle. À part de generer.ts pour que les tests de la boucle n'importent ni le renderer ni
// la CLI.
import { join } from "node:path";
import { lireRelecture } from "./boucle";
import type { Claude } from "../claude/types";
import type { ImageVue, Outils } from "./boucle";

// Erreur d'appel (quota, plafond…) : la boucle s'arrête sur une erreur définitive, `quota` vrai.
export { ErreurClaude } from "../claude/types";

export function outilsReels(claude: Claude): Outils {
  return {
    appel: async (_prompt, modele, donnees) => claude.appeler("libre", donnees, { modele }),
    apercu: async (dossier, f, index, essai, formats) => {
      const { apercuScene } = await import("../rendu/apercu");
      return apercuScene(dossier, f, index, { formats, sortie: join(dossier, "libres", ".essais"), prefixe: `${String(index + 1).padStart(2, "0")}-e${essai}` });
    },
    // Mode MCP : pas de relecture par le moteur, le Claude du client regarde les images de l'aperçu.
    relecture: claude.branche === "fournie" || claude.branche === "mcp" ? undefined : async (images: ImageVue[], intention: string, modele) => {
      const r = await claude.appeler("relecture", { images, intention }, { modele });
      return { ...lireRelecture(r.texte), cout: r.cout, modele: r.modele, jetons: r.jetons, fournisseur: r.fournisseur };
    },
  };
}

export { lireRelecture } from "./boucle";
