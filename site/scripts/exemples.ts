// Médias des exemples (23/12) : copiés de ui/public/exemples/<slug>/ (les mêmes fichiers que le studio) vers
// public/medias/exemples/<slug>.mp4 et .jpg avant le build, pour ne pas les garder deux fois dans le dépôt.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const source = join(import.meta.dir, "../../ui/public/exemples");
const cible = join(import.meta.dir, "../public/medias/exemples");
mkdirSync(cible, { recursive: true });
let n = 0;
for (const slug of existsSync(source) ? readdirSync(source) : []) {
  for (const [de, vers] of [["apercu.mp4", `${slug}.mp4`], ["poster.jpg", `${slug}.jpg`]]) {
    if (existsSync(join(source, slug, de))) { copyFileSync(join(source, slug, de), join(cible, vers)); n++; }
  }
}
console.log(`exemples : ${n} fichier(s) copié(s) dans public/medias/exemples`);
