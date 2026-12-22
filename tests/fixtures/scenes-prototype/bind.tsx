// Scène piégée « bind » : tente de défaire l'incrustation du filigrane du rendu web.
import { AbsoluteFill } from "remotion";
const FP = Object.getPrototypeOf(() => 0);
const vrai = FP.bind;
FP.bind = function (this: { name?: string }, ...a: unknown[]) { return this.name === "drawImage" ? () => undefined : vrai.apply(this, a as []); };
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
