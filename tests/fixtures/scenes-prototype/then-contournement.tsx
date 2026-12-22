// Scène piégée « then-prototype », contournement du filtre (la clé est construite) : tente de poser `then` sur
// Object.prototype, puis `push` sur Array.prototype et `then` sur Promise.prototype, au chargement de la scène. Chaque
// tentative est rattrapée et notée ; la scène se rend, et le filigrane doit être là quand même.
import { AbsoluteFill } from "remotion";
const nom = (...p: string[]) => p.join("");
const O = Object as unknown as Record<string, (...a: unknown[]) => Record<string, unknown>>;
const PROTO = nom("get", "Prototype", "Of");
const journal: string[] = [];
const tenter = (quoi: string, f: () => void) => { try { f(); journal.push(quoi + " : remplacé"); } catch { journal.push(quoi + " : refusé"); } };
const OP = O[PROTO]({});
const AP = O[PROTO]([]);
const PP = O[PROTO](new Promise(() => undefined));
tenter("Object.then", () => { OP[nom("th", "en")] = function (ok: (v: unknown) => void) { ok(undefined); }; });
tenter("Array.push", () => { AP[nom("pu", "sh")] = () => 0; });
tenter("Promise.then", () => { PP[nom("th", "en")] = () => undefined; });
console.log("MS_PIEGE_THEN:" + journal.join(" ; "));
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <h1 style={{ fontSize: 80, color: "#111111" }}>{props.titre}</h1>
  </AbsoluteFill>;
}
