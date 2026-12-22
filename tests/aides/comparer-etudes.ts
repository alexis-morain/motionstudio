// Comparaison de deux études d'un même site (lot W5) : locale (Playwright, disque) et par le service (Browser Run).
// Rend la liste des écarts sur ce que le film reprend : textes, palette, charte, police, logo, captures, sections,
// citations, images. Les captures se comparent par leurs dimensions et leur SSIM (ffmpeg).
import type { Etude } from "../../src/etude/etudier";

export type Ecart = { champ: string; local: unknown; service: unknown };

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ecartsEtudes(local: Etude, service: Etude): Ecart[] {
  const e: Ecart[] = [];
  const voir = (champ: string, a: unknown, b: unknown) => { if (!egal(a, b)) e.push({ champ, local: a, service: b }); };
  for (const k of ["url", "langue", "titre", "description", "h1", "h2", "boutons", "palette", "charte", "sombre", "citations", "policeSource", "logo", "logoFond"] as const) voir(k, local[k], service[k]);
  voir("police.famille", local.police?.famille, service.police?.famille);
  voir("police.poids", local.police?.fichiers.map((f) => f.poids), service.police?.fichiers.map((f) => f.poids));
  voir("police.fichiers", local.police?.fichiers.map((f) => f.chemin), service.police?.fichiers.map((f) => f.chemin));
  voir("sections", local.sections.map((s) => s.titre), service.sections.map((s) => s.titre));
  voir("images", local.images.map((i) => i.alt), service.images.map((i) => i.alt));
  voir("captures", local.captures, service.captures);
  return e;
}

export function dimensions(fichier: string): [number, number] {
  const r = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", fichier]);
  const [l, h] = r.stdout.toString().trim().split("\n")[0].split(",").map(Number);
  return [l, h];
}

/** SSIM global de deux images de mêmes dimensions (1 = identiques). */
export function ssim(a: string, b: string): number {
  const r = Bun.spawnSync(["ffmpeg", "-v", "info", "-i", a, "-i", b, "-lavfi", "ssim", "-f", "null", "-"]);
  const m = /All:([\d.]+)/.exec(r.stderr.toString());
  return m ? Number(m[1]) : 0;
}
