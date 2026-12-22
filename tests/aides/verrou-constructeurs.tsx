// Lancé à part par tests/compilateur.test.ts : verrouille les constructeurs de fonction du processus, puis essaie
// de les rouvrir comme le ferait une scène libre piégée. Écrit le constat en JSON sur stdout.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compiler, verrouillerConstructeurs } from "../../src/libre/compilateur";

verrouillerConstructeurs();
const essai = (f: () => unknown) => { try { f(); return "ouvert"; } catch { return "refusé"; } };
const k = ["con", "struc", "tor"].join("");
const proto = (x: object) => (x as Record<string, (c: string) => unknown>)[k];
const constat: Record<string, unknown> = {
  fonction: essai(() => proto(() => 0)("return 1")),
  asynchrone: essai(() => proto(async () => 0)("return 1")),
  generatrice: essai(() => proto(function* () { /* vide */ })("return 1")),
  generatriceAsynchrone: essai(() => proto(async function* () { /* vide */ })("return 1")),
  nouvelleFonctionDuMoteur: new Function("return 2")(),
  instanceOf: (() => 0) instanceof Function,
};
verrouillerConstructeurs();
constat.idempotent = essai(() => proto(() => 0)("return 1")) === "refusé";
// Une scène qui passe le filtre textuel (clé construite) et tente d'ouvrir Function à l'exécution.
const code = `export default function Scene() {
  const cle = ["con", "struc", "tor"].join("");
  const F = (() => 0)[cle];
  return <p>{String(F("return 1")())}</p>;
}`;
try {
  renderToStaticMarkup(createElement(compiler(code), { props: {}, duree: 1 }));
  constat.scene = "rendue";
} catch (e) {
  constat.scene = String((e as Error).message);
}
console.log(JSON.stringify(constat));
