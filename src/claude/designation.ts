// Qui répond ? Les journaux et les messages du moteur nomment le modèle réellement appelé, et ne disent « Claude » que
// quand c'est Claude. Pur : une branche donne sa `designation` (types.ts), sinon on décide d'après sa branche.
import type { Route } from "../prompts";
import type { Claude, Niveau } from "./types";

// Branches qui n'appellent pas Claude : sans désignation connue, on dit « le modèle » plutôt que de nommer Claude à tort.
const AUTRES_QUE_CLAUDE = new Set(["fournisseur", "chatgpt"]);

/** « Claude », « le modèle gemma4:e4b-it-qat (Ollama) », ou « le modèle » (modèle pas encore choisi). */
export async function quiRepond(claude: Claude, route: Route, niveau?: Niveau): Promise<string> {
  if (claude.designation) {
    try {
      const d = await claude.designation(route, niveau);
      return d === null ? "Claude" : `le modèle ${d}`;
    } catch { return "le modèle"; }
  }
  return AUTRES_QUE_CLAUDE.has(claude.branche) ? "le modèle" : "Claude";
}
/** « appel à Claude » / « appel au modèle X (Ollama) » : le complément de « appel ». */
export const appelA = (qui: string): string => (qui === "Claude" ? "à Claude" : qui.replace(/^le /, "au "));
/** « écriture par Claude » / « écriture par le modèle X (Ollama) ». */
export const parQui = (qui: string): string => `par ${qui}`;
