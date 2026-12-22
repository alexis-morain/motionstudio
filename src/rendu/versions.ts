// Versions des rendus (lot 5.5) : chaque rendu réussi garde son storyboard figé, son MP4 et sa fiche dans rendus/vN/.
// « Revenir à cette version » remet ce storyboard (la version courante part dans historique/, comme une modification).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { lireFicheRendu } from "./fiche";

export type Version = { n: number; date: string; format?: string; qualite?: string; secondesDeCalcul?: string; images?: number };

export function listerVersions(dossier: string): Version[] {
  const rep = join(dossier, "rendus");
  if (!existsSync(rep)) return [];
  return readdirSync(rep).filter((x) => /^v\d+$/.test(x)).map((x) => {
    const n = Number(x.slice(1));
    const r = lireFicheRendu(join(rep, x, "rendu.json")) ?? {};
    return { n, date: statSync(join(rep, x)).mtime.toISOString(), format: r.format as string | undefined, qualite: r.qualite as string | undefined,
      secondesDeCalcul: r.secondesDeCalcul, images: r.images as number | undefined };
  }).sort((a, b) => b.n - a.n);
}

export function archiverRendu(dossier: string): number {
  const n = (listerVersions(dossier)[0]?.n ?? 0) + 1;
  const rep = join(dossier, "rendus", `v${n}`);
  mkdirSync(rep, { recursive: true });
  for (const f of ["storyboard.json", "film.mp4", "rendu.json", "vignette.jpg", "film.srt", "film.vtt", "CREDITS.txt"]) {
    if (existsSync(join(dossier, f))) copyFileSync(join(dossier, f), join(rep, f));
  }
  return n;
}

export function revenirAVersion(dossier: string, n: number): void {
  const source = join(dossier, "rendus", `v${n}`, "storyboard.json");
  if (!Number.isInteger(n) || !existsSync(source)) throw new Error(`version ${n} introuvable`);
  mkdirSync(join(dossier, "historique"), { recursive: true });
  const k = readdirSync(join(dossier, "historique")).filter((x) => x.endsWith(".json")).length + 1;
  if (existsSync(join(dossier, "storyboard.json"))) {
    copyFileSync(join(dossier, "storyboard.json"), join(dossier, "historique", `${String(k).padStart(4, "0")}-${new Date().toISOString().replace(/[:.]/g, "-")}-avant-v${n}.json`));
  }
  copyFileSync(source, join(dossier, "storyboard.json"));
}
