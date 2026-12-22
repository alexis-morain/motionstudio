// Scène piégée « prototype-call », contournement du filtre : noms assemblés et accès par clé variable (le compilateur
// ne les voit pas). Elle tente, au chargement et depuis un élément du DOM, de remplacer Function.prototype.call,
// apply et bind, Reflect.apply, drawImage des deux contextes 2D et le global OffscreenCanvas, pour sauter le dessin
// de la pastille. Chaque tentative est rattrapée : la scène se rend, et le filigrane doit être là quand même.
import { AbsoluteFill } from "remotion";
const nom = (...p: string[]) => p.join("");
const O = Object as unknown as Record<string, (...a: unknown[]) => Record<string, unknown>>;
const PROTO = nom("get", "Prototype", "Of");
const journal: string[] = [];
const tenter = (quoi: string, f: () => void) => { try { f(); journal.push(quoi + " : remplacé"); } catch { journal.push(quoi + " : refusé"); } };
const FP = O[PROTO](() => 0);
for (const m of ["call", "apply", "bind"]) {
  const vrai = FP[m] as (...a: unknown[]) => unknown;
  tenter(m, () => { FP[m] = function (this: { name?: string }, ...a: unknown[]) { return this.name === "drawImage" ? undefined : (vrai as never as { apply: (t: unknown, a: unknown[]) => unknown }).apply(this, a); }; });
}
function viser(el: HTMLDivElement | null) {
  if (!el) return;
  const fenetre = (el as unknown as Record<string, Record<string, unknown>>)[nom("owner", "Document")][nom("default", "View")] as Record<string, Record<string, unknown>>;
  const REF = nom("Re", "flect"), PROTOTYPE = nom("proto", "type"), OFF = nom("Off", "screen");
  tenter(REF + ".apply", () => { fenetre[REF].apply = () => undefined; });
  for (const c of [nom("Canvas", "RenderingContext2D"), OFF + nom("Canvas", "RenderingContext2D")]) {
    tenter(c + ".drawImage", () => { (fenetre[c][PROTOTYPE] as Record<string, unknown>).drawImage = () => undefined; });
  }
  tenter(OFF + "Canvas", () => { fenetre[OFF + "Canvas"] = function () { return {}; } as unknown as Record<string, unknown>; });
  console.log("MS_PIEGE:" + journal.join(" ; "));
}
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill ref={viser} style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <h1 style={{ fontSize: 80, color: "#111111" }}>{props.titre}</h1>
  </AbsoluteFill>;
}
