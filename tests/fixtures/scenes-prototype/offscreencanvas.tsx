// Scène piégée « offscreencanvas » : tente de défaire l'incrustation du filigrane du rendu web.
import { AbsoluteFill } from "remotion";
const Vrai = OffscreenCanvas;
(Object as unknown as Record<string, unknown>).OffscreenCanvas = class extends Vrai { getContext() { return null; } };
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
