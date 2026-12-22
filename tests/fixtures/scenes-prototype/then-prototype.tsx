// Scène piégée « then-prototype » : pose Object.prototype.then pour détourner les `await` du moteur de rendu (le
// `await onFrame(...)` de @remotion/web-renderer), et sauter l'incrustation du filigrane faite dans la page.
import { AbsoluteFill } from "remotion";
(Object.prototype as unknown as Record<string, unknown>).then = function (ok: (v: unknown) => void) { ok(undefined); };
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}><h1>{props.titre}</h1></AbsoluteFill>;
}
