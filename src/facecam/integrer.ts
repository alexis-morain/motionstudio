// Prise face caméra posée dans un film (lot 5.7) : import, transcription, montage sans silences ni hésitations,
// repères (mots-clés, inserts), puis une scène « facecam » insérée dans le storyboard, avant la fin.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Film } from "../film/schema";
import { preparerFilm, sansCodes } from "../rendu/preparer";
import { storyboardMarkdown } from "../storyboard/generer";
import { importerPrise } from "./import";
import { monterPrise } from "./montage";
import { choisirReperes } from "./mots-cles";
import { insererFacecam, sceneFacecam } from "./scene";

export { sceneFacecam } from "./scene";

export async function poserFacecam(dossier: string, prise: string, options: { insert?: string; position?: number } = {}) {
  const d = resolve(dossier);
  if (!existsSync(join(d, "storyboard.json"))) throw new Error("pas de storyboard.json : créer le film d'abord (la face caméra s'insère dans un film)");
  importerPrise(d, prise);
  const m = monterPrise(d);
  const { mots } = JSON.parse(readFileSync(join(d, "facecam", "carte.json"), "utf8"));
  const projet = existsSync(join(d, "projet.json")) ? JSON.parse(readFileSync(join(d, "projet.json"), "utf8")) : {};
  const etude = existsSync(join(d, "etude.json")) ? JSON.parse(readFileSync(join(d, "etude.json"), "utf8")) : {};
  const reperes = choisirReperes(mots, { brief: String(projet.brief ?? "") });
  const insert = options.insert ?? etude.captures?.desktop;
  const f = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")) as Film;
  const scene = sceneFacecam(m.carte, mots, reperes, insert);
  const { film, ajustements } = preparerFilm(insererFacecam(f, scene, options.position));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify(sansCodes(film), null, 2));
  writeFileSync(join(d, "STORYBOARD.md"), storyboardMarkdown(film, ajustements));
  console.log(`face caméra : ${m.dureeSource.toFixed(1)} s de prise, ${m.duree.toFixed(1)} s montées, ${reperes.length} repère(s)`);
  return { duree: m.duree, dureeSource: m.dureeSource, reperes: reperes.length };
}
