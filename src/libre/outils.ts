// Outils réels de la boucle d'écriture : la branche Claude du projet (locale, Worker, clé personnelle, MCP), l'aperçu
// Remotion et la relecture visuelle. À part de generer.ts pour que les tests de la boucle n'importent ni le renderer ni
// la CLI.
import { join } from "node:path";
import { retourRelecture } from "./boucle";
import type { Claude } from "../claude/types";
import { quiRepond } from "../claude/designation";
import type { ImageVue, Outils } from "./boucle";

// Erreur d'appel (quota, plafond…) : la boucle s'arrête sur une erreur définitive, `quota` vrai.
export { ErreurClaude } from "../claude/types";

/** Le modèle de la branche ne lit pas les images : son nom, sinon null (voir Outils.relectureSautee). */
export async function relectureSautee(claude: Claude): Promise<string | null> {
  const c = await claude.capacites?.("relecture");
  return c?.statut === "sauter" ? c.modele : null;
}

/** Avertissement de la branche pour la route libre (modèle local ou sans capacité code connue), sinon null. */
export async function avertissementLibre(claude: Claude): Promise<string | null> {
  const c = await claude.capacites?.("libre");
  return c?.statut === "ok" ? c.avertissement ?? null : null;
}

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
      return retourRelecture(r);
    },
    relectureSautee: () => relectureSautee(claude),
    qui: (modele) => quiRepond(claude, "libre", modele),
    avertissement: () => avertissementLibre(claude),
  };
}

export { lireRelecture } from "./boucle";
