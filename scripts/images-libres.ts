// Images des scènes libres d'un ou plusieurs films (aperçu Remotion, 4 formats, 20, 60 et 95 % de la scène), pour
// comparer deux versions du moteur à l'image près (lot 0.4 : le bac à sable ne doit rien changer aux scènes légitimes).
//   bun scripts/images-libres.ts <sortie> films/libre-saasradar [films/…]
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { preparerFilm } from "../src/rendu/preparer";
import { apercuScene } from "../src/rendu/apercu";

const [sortie, ...dossiers] = process.argv.slice(2);
if (!sortie || !dossiers.length) throw new Error("usage : bun scripts/images-libres.ts <sortie> <dossier de film>…");
const parts = [0.2, 0.6, 0.95];
for (const dossier of dossiers) {
  const { film } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  for (const [i, s] of film.scenes.entries()) {
    if (s.type !== "libre") continue;
    const r = await apercuScene(dossier, film, i, {
      formats: ["16:9", "4:5", "1:1", "9:16"], parts, partsAutres: parts, sortie: join(sortie, basename(dossier)), prefixe: `s${i + 1}`,
    });
    console.log(`${basename(dossier)} scène ${i + 1} : ${r.images.length} images, erreurs ${JSON.stringify(r.erreurs)}, défauts ${r.defauts.length}`);
  }
}
process.exit(0);
