// Mesure du tremblement d'un texte (lot 0.2) : 30 images d'une accroche, avec et sans anti-tremblement.
//   bun scripts/gigue.ts [debut]   (debut = première image, 30 : fin de l'entrée des mots ; 90 : travelling lent)
// Par image : ligne de base (centroïde vertical de l'encre) et bord gauche du premier glyphe (sous-pixel).
// Gigue = écart quadratique moyen au mouvement lissé (polynôme de degré 4), en pixels.
import { mkdtempSync, rmSync } from "node:fs";
import { noterAssemblage } from "../src/rendu/assemblage";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const debut = Number(process.argv[2] ?? 30);
const film = {
  da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null, logoFond: null }, format: "16:9", musique: null, maquettes: "plat", voixOff: null,
  scenes: [{ type: "accroche", duree: 8, lignes: ["Un texte qui zoome lentement"] }, { type: "fin", duree: 3, marque: "M", phrase: "P.", cta: "m.fr" }],
};

// Moindres carrés : résidus d'un polynôme de degré d (équations normales, élimination de Gauss).
function residus(v: number[], d = 4): number[] {
  const t = v.map((_, i) => (i - (v.length - 1) / 2) / v.length);
  const A = Array.from({ length: d + 1 }, (_, i) => Array.from({ length: d + 1 }, (_, j) => t.reduce((s, x) => s + x ** (i + j), 0)));
  const b = Array.from({ length: d + 1 }, (_, i) => t.reduce((s, x, k) => s + v[k] * x ** i, 0));
  for (let i = 0; i <= d; i++) for (let k = i + 1; k <= d; k++) {
    const f = A[k][i] / A[i][i];
    for (let j = i; j <= d; j++) A[k][j] -= f * A[i][j];
    b[k] -= f * b[i];
  }
  const c = Array(d + 1).fill(0);
  for (let i = d; i >= 0; i--) c[i] = (b[i] - A[i].slice(i + 1).reduce((s, a, j) => s + a * c[i + 1 + j], 0)) / A[i][i];
  return v.map((y, k) => y - c.reduce((s, ci, i) => s + ci * t[k] ** i, 0));
}
const rms = (v: number[]) => Math.sqrt(residus(v).reduce((s, r) => s + r * r, 0) / v.length);

const serveUrl = await bundle({ entryPoint: join(import.meta.dir, "../src/index.ts"), enableCaching: false });
// Assemblage et images supprimés à la sortie (lot garde-remotion : le dossier temporaire se remplissait).
noterAssemblage(serveUrl);
const nav = await openBrowser("chrome", { chromiumOptions: { gl: "angle" } });
const dossier = mkdtempSync(join(tmpdir(), "ms-gigue-"));
process.once("exit", () => rmSync(dossier, { recursive: true, force: true }));
for (const fluide of [false, true]) {
  const inputProps = { ...film, fluide };
  const composition = await selectComposition({ serveUrl, id: "film", inputProps, puppeteerInstance: nav });
  const L = composition.width, H = composition.height;
  const lignes: number[] = [], bords: number[] = [];
  for (let i = 0; i < 30; i++) {
    const png = join(dossier, `${fluide}-${i}.png`);
    await renderStill({ serveUrl, composition, frame: debut + i, inputProps, output: png, imageFormat: "png", puppeteerInstance: nav });
    const px = Bun.spawnSync(["ffmpeg", "-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout;
    // Zone du texte, sous le fil d'accent ; encre = assombrissement au-delà de 60 (la trame de points reste dessous).
    const encre = (x: number, y: number) => { const v = 255 - px[y * L + x]; return v > 60 ? v : 0; };
    let s = 0, sy = 0;
    const colonnes = new Float64Array(L);
    for (let y = Math.round(H * 0.435); y < H; y++) for (let x = 0; x < L; x++) { const v = encre(x, y); s += v; sy += v * y; colonnes[x] += v; }
    lignes.push(sy / s);
    const max = Math.max(...colonnes), seuil = max / 2;
    const k = colonnes.findIndex((c) => c > seuil);
    bords.push(k - 1 + (seuil - colonnes[k - 1]) / (colonnes[k] - colonnes[k - 1]));
  }
  console.log(`${fluide ? "avec" : "sans"} anti-tremblement : ligne de base ${rms(lignes).toFixed(4)} px, bord gauche ${rms(bords).toFixed(4)} px`);
}
await nav.close({ silent: true });
