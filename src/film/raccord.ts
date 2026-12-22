// Transitions liées (lot 0.4) : direction, courbes et raccord des vitesses, sans React.
// Un raccord coupe au milieu de la transition : la scène sortante part à l'arrêt et accélère dans une direction,
// l'entrante arrive dans la même direction à la même vitesse et freine jusqu'à l'arrêt. L'œil suit un seul
// mouvement, comme un panoramique filé.
import { FPS, TRANSITION_IMAGES, type Film, type Scene, type Transition } from "./schema";

// Courbe de Bézier cubique à la manière de CSS : (0,0), (x1,y1), (x2,y2), (1,1).
export type Bezier = readonly [number, number, number, number];

const coord = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3;

export function evaluer([x1, y1, x2, y2]: Bezier, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  // x(t) = u par dichotomie (x est croissant pour x1, x2 dans [0, 1]).
  let [bas, haut] = [0, 1];
  for (let i = 0; i < 50; i++) {
    const t = (bas + haut) / 2;
    if (coord(x1, x2, t) < u) bas = t; else haut = t;
  }
  return coord(y1, y2, (bas + haut) / 2);
}

// Pente de sortie du panoramique : la vitesse au moment de la coupe vaut 2,2 fois la vitesse moyenne de la sortie.
const PENTE_SORTIE = 2.2;

// Courbes de sortie (accélère depuis l'arrêt) et d'entrée (part à la vitesse de la sortie, freine jusqu'à l'arrêt).
// Les distances peuvent différer (un zoom se mesure en logarithme de l'échelle) : la pente d'entrée compense.
export function pentesAuxBords(sortie: { distance: number; duree: number }, entree: { distance: number; duree: number }): { sortie: Bezier; entree: Bezier } {
  const a = 0.3;
  const courbeSortie: Bezier = [0.4, 0, 1 - a, 1 - a * PENTE_SORTIE];
  const vitesse = (sortie.distance * PENTE_SORTIE) / sortie.duree;
  const pente = (vitesse * entree.duree) / Math.max(1e-6, entree.distance);
  // Point de contrôle sur la tangente de départ, sous 0,9 en hauteur : la courbe reste entre 0 et 1, monotone.
  const b = Math.min(0.4, 0.9 / pente);
  return { sortie: courbeSortie, entree: [b, b * pente, 0.7, 1] };
}

const CAPTURES = new Set<Scene["type"]>(["site", "mobile", "appareils", "sections", "image", "video"]);

// Règle fixe, quand le storyboard ne choisit pas (décision 4).
export function regleParPaire(avant: Scene["type"], apres: Scene["type"]): Transition {
  if (apres === "fin") return "rideau";
  const [a, b] = [CAPTURES.has(avant), CAPTURES.has(apres)];
  if (a && b) return "glissement";
  if (!a && b) return "zoom-avant";
  if (a && !b) return "zoom-arriere";
  return "haut";
}

// Transition d'entrée de chaque scène (null pour la première).
export const transitionsDuFilm = (f: Pick<Film, "scenes">): (Transition | null)[] =>
  f.scenes.map((s, i) => (i === 0 ? null : s.transition ?? regleParPaire(f.scenes[i - 1].type, s.type)));

// Repères de bruitage (« whoosh », lot 2.5) : un par transition, à l'image de la coupe.
export function reperesTransitions(f: Pick<Film, "scenes">, fps = FPS): { image: number; transition: Transition }[] {
  const types = transitionsDuFilm(f);
  const reperes: { image: number; transition: Transition }[] = [];
  let debut = 0;
  f.scenes.forEach((s, i) => {
    if (i > 0) reperes.push({ image: debut + TRANSITION_IMAGES / 2, transition: types[i]! });
    debut += Math.round(s.duree * fps) - TRANSITION_IMAGES;
  });
  return reperes;
}
