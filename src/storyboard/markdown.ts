// STORYBOARD.md d'un film : tableau des scènes et contrôles. Pur (studio local, CLI, studio web).
import { dureeFilmImages, FPS, TRANSITION_IMAGES, type Film } from "../film/schema";
import { textesDeScene } from "./controles";

const virgule = (n: number) => n.toFixed(1).replace(".", ",");

export function storyboardMarkdown(f: Film, notes: string[]): string {
  let t = 0;
  const lignes = f.scenes.map((sc, i) => {
    const l = `| ${i + 1} | ${virgule(t)} s | ${sc.type} | ${textesDeScene(sc).join(" / ")} |`;
    t += sc.duree - TRANSITION_IMAGES / FPS;
    return l;
  });
  return [
    "# Storyboard",
    "",
    `Durée totale : ${virgule(dureeFilmImages(f) / FPS)} s, ${f.scenes.length} scènes. DA : fond ${f.da.fond}, texte ${f.da.texte}, accent ${f.da.accent}, police ${f.da.police?.famille ?? "aucune"}.`,
    "",
    "| # | Début | Scène | Textes |",
    "|---|---|---|---|",
    ...lignes,
    "",
    ...(notes.length ? ["## Contrôles", "", ...notes.map((n) => `- ${n}`), ""] : []),
    "Pour corriger : modifier `storyboard.json` (les textes, l'ordre, les durées), puis `bun scripts/ms.ts rendre <dossier>`.",
    "",
  ].join("\n");
}
