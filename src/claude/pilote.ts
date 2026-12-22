// Pilotage par MCP (« apporte ton Claude ») : le Claude du client tient la plume, le moteur garde les contrôles.
//   consigneClaude    joue l'action avec un Claude qui s'arrête au premier appel et rend son prompt (route et images)
//   soumettreReponse  rejoue l'action avec la réponse du client (claudeFourni) : schéma, chiffres sourcés, mots bannis,
//                     mise en page, compilateur ; acceptée, refusée avec sa raison, ou suite (une autre route attend).
// Une seule source pour les données de chaque route : les actions elles-mêmes, pas une copie de leur préparation.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { construirePrompt, imagesDe, type DonneesRoutes, type Route } from "../prompts";
import { claudeFourni } from "./fournie";
import { ErreurClaude, type Claude } from "./types";

export type Action = "storyboard" | "retouche" | "libre";
export type Cible = { position?: number; demande?: string };
export type Consigne = { route: Route; prompt: string; images: string[] };
export type Resultat = { etat: "fait" | "refus" | "suite"; message: string; aRelire?: string[] };

class Capture extends Error {
  constructor(readonly route: Route, readonly donnees: unknown) { super(`capture de la route ${route}`); }
}

// Claude qui ne répond jamais : il garde la route et les données du premier appel, puis arrête l'action.
function claudeCapture(): Claude & { capture?: Capture } {
  const c: Claude & { capture?: Capture } = {
    branche: "fournie",
    async appeler(route, donnees) {
      c.capture = new Capture(route, donnees);
      throw new ErreurClaude("consigne relevée", { definitive: true, code: "capture" });
    },
  };
  return c;
}

const lireFilm = (dossier: string) => JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));

async function jouer(dossier: string, action: Action, claude: Claude, cible: Cible): Promise<Resultat> {
  const n = cible.position ?? 0;
  if (action === "storyboard") {
    const { genererStoryboard } = await import("../storyboard/generer");
    // Scènes libres laissées à écrire : chacune a sa propre consigne (action « libre »).
    const f = await genererStoryboard(dossier, "", claude, undefined, undefined, async (_d, film) => film);
    const libres = f.scenes.flatMap((s, i) => (s.type === "libre" && !s.fichier ? [i + 1] : []));
    return { etat: "fait", message: `storyboard accepté (${f.scenes.length} scènes).${libres.length ? ` Scènes libres à écrire : ${libres.join(", ")} (action « libre »).` : ""}` };
  }
  if (action === "retouche") {
    if (!cible.demande) throw new Error("retouche : la demande manque");
    const { modifierScene } = await import("../storyboard/demande");
    const r = await modifierScene(dossier, n - 1, cible.demande, { appel: claude });
    return { etat: "fait", message: `scène ${n} modifiée : ${JSON.stringify(r.scene)}` };
  }
  const { preparerFilm, sansCodes } = await import("../rendu/preparer");
  const { ecrireSceneLibre } = await import("../libre/generer");
  const { storyboardMarkdown } = await import("../storyboard/generer");
  const { film } = preparerFilm(lireFilm(dossier));
  if (film.scenes[n - 1]?.type !== "libre") throw new Error(`la scène ${n} n'est pas une scène libre`);
  const r = await ecrireSceneLibre(dossier, film, n - 1, { claude });
  if (!r.reussi) throw new ErreurClaude(r.erreur ?? "scène libre refusée", { definitive: true, code: "reponse-refusee" });
  const { film: ajuste, ajustements } = preparerFilm(sansCodes(r.film));
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sansCodes(ajuste), null, 2));
  writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(ajuste, ajustements));
  return { etat: "fait", message: `scène ${n} écrite (${r.fichier}). Regarde les images de l'aperçu avant de la garder ; sinon soumets une version corrigée.`, aRelire: r.aRelire };
}

export async function consigneClaude(dossier: string, action: Action, cible: Cible = {}): Promise<Consigne> {
  const c = claudeCapture();
  try {
    await jouer(dossier, action, c, cible);
  } catch (e) {
    if (!c.capture) throw e;
  }
  if (!c.capture) throw new Error(`l'action « ${action} » n'a demandé aucun appel à Claude`);
  const { route, donnees } = c.capture;
  return { route, prompt: construirePrompt(route, donnees as DonneesRoutes[Route], "lecture"), images: imagesDe(route, donnees as DonneesRoutes[Route]) };
}

export async function soumettreReponse(dossier: string, action: Action, route: Route, reponse: string, cible: Cible = {}): Promise<Resultat> {
  try {
    return await jouer(dossier, action, claudeFourni({ [route]: reponse }), cible);
  } catch (e) {
    if (e instanceof ErreurClaude && e.code === "mcp") {
      // La réponse soumise est passée ; une autre route attend la sienne (après la charte, le storyboard).
      const suivante = /route « (\w+) »/.exec(e.message)?.[1] ?? "suivante";
      return { etat: "suite", message: `réponse « ${route} » prise en compte. Demande maintenant la consigne (route ${suivante}) avec consigne_claude.` };
    }
    if (e instanceof ErreurClaude && e.code === "reponse-refusee") return { etat: "refus", message: e.message };
    return { etat: "refus", message: String((e as Error).message ?? e) };
  }
}
