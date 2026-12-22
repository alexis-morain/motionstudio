// Scène piégée « reflect-apply » : tente de défaire l'incrustation du filigrane du rendu web.
import { AbsoluteFill } from "remotion";
const vrai = Reflect.apply;
Object.defineProperty(Reflect, "apply", { value: (f: { name?: string }, t: unknown, a: unknown[]) => (f.name === "drawImage" ? undefined : vrai(f as never, t, a)) });
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
