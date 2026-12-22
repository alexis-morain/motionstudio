// Aperçu d'une scène libre, partie pure (lot W7) : film d'aperçu et images à regarder. Partagé par l'aperçu Remotion du
// Mac (src/rendu/apercu.ts) et l'aperçu du studio web (cadre de rendu isolé).
import { TRANSITION_IMAGES, type Film, type Scene } from "../film/schema";

export const PARTS_APERCU = [0.2, 0.6, 0.95];

// Film d'aperçu : la scène seule, suivie de la fin du film (le schéma veut une fin), sans transition d'entrée.
export function filmDApercu(f: Film, index: number): Film {
  const s = { ...f.scenes[index], transition: undefined } as Scene;
  const fin = f.scenes.at(-1)!;
  return { ...f, scenes: index === f.scenes.length - 1 ? [s] : [s, fin] };
}

// Images à regarder dans une scène de n images : des parts de sa durée, la dernière avant la transition de sortie.
export function imagesDeLaScene(n: number, parts: number[], suivie: boolean): number[] {
  const derniere = suivie ? n - TRANSITION_IMAGES - 2 : n - 1;
  return parts.map((p) => Math.max(0, Math.min(derniere, Math.round(n * p))));
}

