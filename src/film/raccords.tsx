// Présentation des raccords (lot 0.4) pour @remotion/transitions, à côté du rideau.
// Première moitié : la scène sortante accélère dans la direction ; seconde moitié : l'entrante arrive à la même
// vitesse et freine. Un léger flou suit la vitesse, comme un panoramique filé. Le fond du film comble les bords.
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { evaluer, pentesAuxBords, type Bezier } from "./raccord";
import type { Transition } from "./schema";

export type DirectionRaccord = Exclude<Transition, "rideau" | "glissement">;
// `fondSortant` : ce qui se voit derrière la scène qui part, `fondEntrant` derrière celle qui arrive (temps-fort.ts : le
// fond de l'autre scène, pour qu'une coupe d'un fond clair à un fond fort ne change la couleur de nulle part où rien ne bouge).
type Props = { direction: DirectionRaccord; fondSortant: string; fondEntrant: string };

// Part du cadre parcourue par chaque scène ; zooms en échelle (sortie, entrée).
const COURSE = 0.5;
const ZOOM = { avant: [2.5, 0.6], arriere: [0.6, 2.5] } as const;
const FLOU_MAX = 6;

function courbes(direction: DirectionRaccord): { sortie: Bezier; entree: Bezier; dA: number; dB: number } {
  if (direction === "zoom-avant" || direction === "zoom-arriere") {
    const [a, b] = direction === "zoom-avant" ? ZOOM.avant : ZOOM.arriere;
    const dA = Math.abs(Math.log(a));
    const dB = Math.abs(Math.log(b));
    return { ...pentesAuxBords({ distance: dA, duree: 0.5 }, { distance: dB, duree: 0.5 }), dA, dB };
  }
  return { ...pentesAuxBords({ distance: COURSE, duree: 0.5 }, { distance: COURSE, duree: 0.5 }), dA: COURSE, dB: COURSE };
}

const Raccord = ({ children, presentationDirection, presentationProgress: p, passedProps }: TransitionPresentationComponentProps<Props>) => {
  const { width, height } = useVideoConfig();
  const { direction } = passedProps;
  const sortante = presentationDirection === "exiting";
  const fond = sortante ? passedProps.fondSortant : passedProps.fondEntrant;
  // Hors de sa transition (une scène est enveloppée par sa transition d'entrée et par celle de sortie), la scène
  // s'affiche telle quelle : aucun fond peint qui cacherait la scène voisine.
  if (p <= 0 && sortante) return <AbsoluteFill>{children}</AbsoluteFill>;
  if (p >= 1 && !sortante) return <AbsoluteFill>{children}</AbsoluteFill>;
  if (sortante ? p >= 0.5 : p < 0.5) return <AbsoluteFill style={{ opacity: 0 }}>{children}</AbsoluteFill>;
  const c = courbes(direction);
  // Avancée u de la moitié en cours, position (0 → 1) sur la courbe, et vitesse relative pour le flou.
  const u = sortante ? p * 2 : p * 2 - 1;
  const courbe = sortante ? c.sortie : c.entree;
  const pos = evaluer(courbe, u);
  const h = 0.02;
  const vitesse = Math.abs(evaluer(courbe, Math.min(1, u + h)) - evaluer(courbe, Math.max(0, u - h))) / (Math.min(1, u + h) - Math.max(0, u - h));
  const flou = Math.min(FLOU_MAX, vitesse * 2.2);
  let transform: string;
  if (direction === "zoom-avant" || direction === "zoom-arriere") {
    const [a, b] = direction === "zoom-avant" ? ZOOM.avant : ZOOM.arriere;
    transform = `scale(${sortante ? a ** pos : b ** (1 - pos)})`;
  } else {
    const horizontal = direction === "gauche" || direction === "droite";
    const signe = direction === "gauche" || direction === "haut" ? -1 : 1;
    const cote = horizontal ? width : height;
    const decalage = sortante ? signe * COURSE * cote * pos : -signe * COURSE * cote * (1 - pos);
    transform = horizontal ? `translateX(${decalage}px)` : `translateY(${decalage}px)`;
  }
  return (
    <AbsoluteFill style={{ background: fond }}>
      <AbsoluteFill style={{ transform, filter: flou > 0.3 ? `blur(${flou.toFixed(2)}px)` : undefined, willChange: "transform" }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

export const raccord = (props: Props): TransitionPresentation<Props> => ({ component: Raccord, props });
