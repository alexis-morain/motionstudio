import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { AbsoluteFill } from "remotion";

// Transition « rideau » : un panneau de la couleur d'accent (le fil graphique) traverse l'écran,
// couvre la scène qui sort puis découvre celle qui entre.
type Props = { couleur: string };

const Rideau = ({ children, presentationDirection, presentationProgress: p, passedProps }: TransitionPresentationComponentProps<Props>) => {
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const couvre = p < 0.5;
  const echelle = couvre ? p * 2 : (1 - p) * 2;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: couvre ? 0 : 1 }}>{children}</AbsoluteFill>
      <AbsoluteFill style={{ background: passedProps.couleur, transformOrigin: couvre ? "left center" : "right center", transform: `scaleX(${echelle})` }} />
    </AbsoluteFill>
  );
};

export const rideau = (props: Props): TransitionPresentation<Props> => ({ component: Rideau, props });
