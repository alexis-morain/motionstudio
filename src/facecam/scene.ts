// Parties pures de la face caméra (lot W6 : partagées par le Mac et le studio web) : amorce de whisper, scène
// « facecam » et sa place dans le storyboard.
import type { Film } from "../film/schema";
import type { choisirReperes } from "./mots-cles";

// Amorce de whisper tirée de l'étude du film (nom, titre) : la prise parle de la marque, whisper doit connaître son nom.
export function amorceDuFilm(etude: { titre?: string; h1?: string }): string {
  const vus = new Set<string>();
  const morceaux = [etude.titre, etude.h1].map((x) => (x ?? "").trim().replace(/[.\s]+$/, "")).filter((x) => x && !vus.has(x) && vus.add(x));
  return morceaux.map((x) => `${x}.`).join(" ").slice(0, 200);
}

export function sceneFacecam(carte: { duree: number }, mots: { texte: string; debut: number; fin: number }[], reperes: ReturnType<typeof choisirReperes>, insert?: string) {
  return { type: "facecam" as const, duree: Math.round(carte.duree * 100) / 100, fichier: "facecam/prise-montee.mp4", mots, reperes: reperes.slice(0, 60), ...(insert ? { insert } : {}) };
}

// Une seule prise par film : une nouvelle prise remplace l'ancienne scène face caméra. Place : `position` (à partir de
// 1), sinon avant la fin.
export function insererFacecam(f: Film, scene: ReturnType<typeof sceneFacecam>, position?: number): Film {
  const i = position !== undefined ? position - 1 : Math.max(0, f.scenes.length - 1);
  const scenes = f.scenes.filter((s) => s.type !== "facecam");
  scenes.splice(Math.min(i, scenes.length - (scenes.at(-1)?.type === "fin" ? 1 : 0)), 0, scene as never);
  return { ...f, scenes };
}
