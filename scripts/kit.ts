// Planche du kit des scènes libres : bun scripts/kit.ts <dossier de sortie> [formats…] [--sombre]
// Rend la composition « kit » aux trois quarts de chaque scène, contrôle la mise en page et assemble une planche
// par format. Un seul rendu à la fois sur la machine (cache webpack partagé).
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { noterAssemblage } from "../src/rendu/assemblage";
import { DUREE_DEMO } from "../src/libre/demo";
import { PREFIXE_LINT } from "../src/film/mise-en-page";

const args = process.argv.slice(2);
const sortie = resolve(args.find((a) => !a.startsWith("--") && !/^\d+:\d+$/.test(a)) ?? "renders/kit");
const formats = args.filter((a) => /^\d+:\d+$/.test(a));
const sombre = args.includes("--sombre");
mkdirSync(sortie, { recursive: true });

const serveUrl = await bundle({ entryPoint: join(import.meta.dir, "../src/index.ts"), publicDir: join(import.meta.dir, "../tests/fixtures/site") });
noterAssemblage(serveUrl); // supprimé à la sortie (lot garde-remotion)
const chromiumOptions = { gl: "angle" as const };
const navigateur = await openBrowser("chrome", { chromiumOptions });
let defauts = 0;
try {
  for (const format of formats.length ? formats : ["16:9", "9:16"]) {
    const inputProps = { format, sombre };
    const composition = await selectComposition({ serveUrl, id: "kit", inputProps, puppeteerInstance: navigateur, chromiumOptions });
    const fichiers: string[] = [];
    for (let i = 0; i < composition.durationInFrames / (DUREE_DEMO * 30); i++) {
      for (const part of [0.45, 0.75]) {
        const frame = Math.round((i + part) * DUREE_DEMO * 30);
        const fichier = join(sortie, `${format.replace(":", "x")}${sombre ? "-sombre" : ""}-${String(frame).padStart(4, "0")}.png`);
        await renderStill({
          serveUrl, composition, frame, inputProps, output: fichier, puppeteerInstance: navigateur, chromiumOptions,
          onBrowserLog: (log) => {
            if (!log.text.includes(PREFIXE_LINT)) return;
            const m = JSON.parse(log.text.slice(log.text.indexOf(PREFIXE_LINT) + PREFIXE_LINT.length));
            for (const d of m.defauts ?? []) { defauts++; console.log(`  ${format} image ${m.image} : ${JSON.stringify(d)}`); }
            if (m.erreur) console.log(`  ${format} image ${m.image} : erreur ${m.erreur}`);
          },
        });
        fichiers.push(fichier);
      }
    }
    const planche = join(sortie, `planche-${format.replace(":", "x")}${sombre ? "-sombre" : ""}.png`);
    const entrees = fichiers.flatMap((f) => ["-i", f]);
    const colonnes = composition.width > composition.height ? 2 : 4;
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...entrees, "-filter_complex",
      `${fichiers.map((_, k) => `[${k}:v]scale=${composition.width > composition.height ? 800 : 400}:-1[v${k}]`).join(";")};${fichiers.map((_, k) => `[v${k}]`).join("")}xstack=inputs=${fichiers.length}:layout=${dispo(fichiers.length, colonnes, composition.width > composition.height ? [800, 450] : [400, 711])}`,
      planche]);
    console.log(`planche : ${planche}`);
  }
} finally {
  await navigateur.close({ silent: true }).catch(() => undefined);
}
console.log(defauts ? `${defauts} défaut(s) de mise en page` : "aucun défaut de mise en page");

function dispo(n: number, colonnes: number, [l, h]: number[]): string {
  return Array.from({ length: n }, (_, k) => `${(k % colonnes) * l}_${Math.floor(k / colonnes) * h}`).join("|");
}
