// Directions visuelles (lot B2), partie pure : partagée par le moteur et l'interface. En choisir une est une retouche
// ordinaire du style dans la page (enregistrée seule, annulable par Cmd+Z). Les textes ne changent pas.
import type { DA, Scene } from "../film/schema";

// Tout le style, thème sombre du site compris : le garder sous une autre palette mêlerait deux chartes. Le logo reste.
const CLES = ["fond", "texte", "accent", "police", "logoFond", "surface", "bordure", "texteSecondaire", "rayon", "ombre", "palette", "sombre"] as const;
export type Style = Pick<DA, (typeof CLES)[number]>;
export type Direction = { nom: string; raison: string; style: Style };
/** `avant` : le style du film au moment de la demande. */
export type Directions = { date: string; avant: Style; choix: Direction[] };

export const styleDe = (da: DA): Style =>
  Object.fromEntries(CLES.filter((k) => da[k] !== undefined).map((k) => [k, da[k]])) as Style;

export function appliquerStyle(da: DA, style: Style): DA {
  const reste = Object.fromEntries(Object.entries(da).filter(([k]) => !(CLES as readonly string[]).includes(k)));
  return { ...reste, ...style } as DA;
}

const trier = (x: unknown): unknown => (Array.isArray(x) ? x.map(trier)
  : x && typeof x === "object" ? Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, trier(v)]) : x);
export const memeStyle = (da: DA, style: Style): boolean => JSON.stringify(trier(styleDe(da))) === JSON.stringify(trier(style));

// Scènes posées sur le fond du film (les captures toujours, les textes le plus souvent), de la plus parlante à la moins.
const SUR_FOND = ["site", "appareils", "sections", "mobile", "graphique", "etapes", "points", "image"];
/** Scènes montrées en exemple : l'accroche, puis une scène sur le fond ordinaire, que l'accroche ne montre pas toujours. */
export function scenesTemoins(scenes: Scene[]): number[] {
  const accroche = scenes.findIndex((s) => s.type === "accroche");
  const premiere = accroche >= 0 ? accroche : Math.max(0, scenes.findIndex((s) => s.type !== "libre"));
  const seconde = SUR_FOND.map((t) => scenes.findIndex((s, i) => i !== premiere && s.type === t)).find((i) => i >= 0);
  return seconde === undefined ? [premiere] : [premiere, seconde];
}
