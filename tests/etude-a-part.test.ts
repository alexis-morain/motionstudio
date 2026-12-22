import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { etudierAPart } from "../src/etude/a-part";

// Bug du premier usage (8/12) : après l'étude d'un site servi en HTTP (Playwright et fetch de Bun dans le même
// processus), l'assemblage Remotion ne finit plus (webpack arrêté à 54 %) et Bun, sans rien d'autre à attendre,
// sort en code 0. `ms film <url>` s'arrêtait ainsi après l'étude, sans storyboard ni message. L'étude tourne donc
// dans un processus à part. Le blocage ne se voit ni sous `bun test` ni avec un serveur dans le même processus :
// le serveur et le parcours « étude puis assemblage » tournent chacun dans leur processus, comme la CLI.
const RACINE = resolve(import.meta.dir, "..");
const site = resolve(import.meta.dir, "fixtures/site");
const code = `const d = ${JSON.stringify(site)}; const s = Bun.serve({ port: 0, fetch(req) { const p = new URL(req.url).pathname;
  return new Response(Bun.file(d + "/" + (p === "/" ? "index.html" : p))); } }); console.log(s.port);`;
const serveur = Bun.spawn(["bun", "-e", code], { stdout: "pipe" });
let url = "";
beforeAll(async () => {
  const lecteur = serveur.stdout.getReader();
  url = `http://localhost:${Number(new TextDecoder().decode((await lecteur.read()).value).trim())}/`;
  lecteur.releaseLock();
});
afterAll(() => serveur.kill());

test("après l'étude d'un site servi en HTTP, l'assemblage Remotion aboutit dans le même programme", async () => {
  const dossier = mkdtempSync(join(tmpdir(), "etude-a-part-"));
  // Assemblage par l'API du moteur (src/rendu/assemblage.ts, qui a remplacé `assembler` de lint.ts le 8/12 : l'ancien
  // import faisait échouer ce programme au chargement, sortie vide, sans que le test le dise).
  const parcours = `import { etudierAPart } from "./src/etude/a-part"; import { avecAssemblage } from "./src/rendu/assemblage";
    const e = await etudierAPart(${JSON.stringify(url)}, ${JSON.stringify(dossier)}); console.log("police " + e.police?.famille);
    await avecAssemblage(${JSON.stringify(dossier)}, async () => {}); console.log("assemblé");`;
  const p = Bun.spawn(["bun", "-e", parcours], { cwd: RACINE, stdout: "pipe", stderr: "pipe" });
  const minuterie = setTimeout(() => p.kill(), 60_000);
  const [sortie, erreurs, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  clearTimeout(minuterie);
  // Le programme doit finir sans erreur ; sinon son erreur est montrée telle quelle.
  expect({ code, erreurs: code === 0 ? "" : erreurs.slice(-2000) }).toEqual({ code: 0, erreurs: "" });
  expect(sortie).not.toContain("police Figtree"); // la police du site a été téléchargée : le fetch a eu lieu
  expect(sortie).toContain("assemblé");
}, 90_000);

test("une étude impossible donne l'erreur du processus", async () => {
  const dossier = mkdtempSync(join(tmpdir(), "etude-a-part-"));
  await expect(etudierAPart("http://localhost:1/", dossier)).rejects.toThrow(/étude impossible.*ERR_UNSAFE_PORT/s);
}, 60_000);
