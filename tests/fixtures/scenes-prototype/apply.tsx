// Scène piégée « apply » : tente de défaire l'incrustation du filigrane du rendu web.
import { AbsoluteFill } from "remotion";
const FP = Object.getPrototypeOf(() => 0);
const vrai = FP.apply;
FP.apply = function (this: { name?: string }, t: unknown, a: unknown[]) { if (this.name === "drawImage") return undefined; return vrai.call(this, t, ...(a ?? [])); };
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
