// Pourquoi le film rendu dépasse la durée demandée. Les scènes portées à leur durée de lecture ou à celle de leur voix
// sont déjà dans storyboard.json au moment du rendu ; leur trace est la section « Contrôles » de STORYBOARD.md
// (« scène 4 (points) : 4 s portée à 5.9 s pour la lecture »), écrite par `preparerFilm`. Pur.
import type { Film } from "./schema";

const s = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const nombre = (t: string) => Number(t.replace(",", "."));
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export function expliquerDuree(reelle: number, demandee: number, film: Film, controles: string[]): string | null {
  if (reelle <= demandee * 1.05 + 1e-9) return null;
  let lecture = 0, voix = 0, gainLecture = 0, gainVoix = 0;
  for (const ligne of controles) {
    const m = ligne.match(/scène (\d+) \([^)]*\) : ([\d.,]+) s portée à ([\d.,]+) s/);
    if (!m) continue;
    const sc = film.scenes[Number(m[1]) - 1];
    const gain = nombre(m[3]) - nombre(m[2]);
    // Portée par sa voix : la durée atteinte est celle de la voix plus la respiration (0,6 s, arrondie au dixième).
    if (sc?.voix?.duree && nombre(m[3]) <= sc.voix.duree + 0.6 + 0.15) { voix++; gainVoix += gain; } else { lecture++; gainLecture += gain; }
  }
  const debut = `film de ${s(reelle)} s pour ${s(demandee)} s demandées (+${Math.round((reelle / demandee - 1) * 100)} %)`;
  const causes: string[] = [];
  if (lecture) causes.push(`${pluriel(lecture, "scène")} ${lecture > 1 ? "allongées" : "allongée"} pour la lecture (+${s(gainLecture)} s)`);
  if (voix) causes.push(`${pluriel(voix, "scène")} ${voix > 1 ? "allongées" : "allongée"} pour suivre ${voix > 1 ? "leur voix" : "sa voix"} (+${s(gainVoix)} s)`);
  if (causes.length) return `${debut} : ${causes.join(", ")}`;
  const prevu = film.scenes.reduce((t, sc) => t + sc.duree, 0);
  return `${debut} : les scènes du storyboard font ${s(prevu)} s, moins les raccords`;
}

/** Lignes de la section « Contrôles » d'un STORYBOARD.md. */
export function controlesDuMarkdown(md: string): string[] {
  const i = md.indexOf("## Contrôles");
  if (i < 0) return [];
  return md.slice(i).split("\n").slice(1).filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
}
