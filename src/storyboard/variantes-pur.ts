// Variantes de l'accroche (lot B5), partie pure : partagée par le moteur et l'interface. Choisir une variante est une
// retouche ordinaire du storyboard dans la page (enregistrée seule, annulable par Cmd+Z).
import type { Scene } from "../film/schema";

/** `scene` : position (1 pour la première) au moment de la demande ; `avant` : la scène telle qu'elle était. */
export type Variantes = { scene: number; date: string; avant: Scene; choix: Scene[] };

// Une ouverture ne porte qu'un nom, une scène libre a son propre parcours.
export const peutVarier = (scenes: Scene[], i: number): boolean => {
  const type = scenes[i]?.type;
  return type === "accroche" || (i === 0 && !!type && type !== "ouverture" && type !== "libre");
};

export const variantesUtiles = (v: Variantes | null | undefined, scenes: Scene[], i: number): Variantes | null =>
  v && v.scene === i + 1 && scenes[i]?.type === v.avant.type ? v : null;

const REGLAGES = ["duree", "voix", "motCle", "transition", "fond", "sfx"];
export function memesTextes(a: Scene, b: Scene): boolean {
  const cle = (s: Scene) => JSON.stringify(Object.entries(s).filter(([k, x]) => x !== undefined && !REGLAGES.includes(k)).sort(([x], [y]) => (x < y ? -1 : 1)));
  return cle(a) === cle(b);
}

/** La variante prend la place des textes ; transition, fond et bruitages restent ceux réglés sur la scène. */
export function appliquerVariante(actuelle: Scene, variante: Scene): Scene {
  const r: Record<string, unknown> = { ...variante, duree: Math.max(actuelle.duree, variante.duree) };
  for (const k of ["transition", "fond", "sfx"]) {
    const x = (actuelle as Record<string, unknown>)[k];
    if (x === undefined) delete r[k]; else r[k] = x;
  }
  return r as Scene;
}
