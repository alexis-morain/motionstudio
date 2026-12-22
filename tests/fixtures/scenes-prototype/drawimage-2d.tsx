// Scène piégée « drawimage-2d » : tente de défaire l'incrustation du filigrane du rendu web.
import { AbsoluteFill } from "remotion";
CanvasRenderingContext2D.prototype.drawImage = function () { /* rien */ };
OffscreenCanvasRenderingContext2D.prototype.drawImage = function () { /* rien */ };
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
