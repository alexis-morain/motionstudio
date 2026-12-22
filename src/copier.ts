// Copie d'un film pour un autre format (premier usage, défaut 9) : ms copier films/<nom> films/<nom>-9x16 --format 9:16.
// Tout ce qui fait le film est copié (étude, captures, images, voix, scènes libres, musique, storyboard) ; ce qui
// sort d'un rendu ne l'est pas (film.mp4, rendus/, exports/, contrôles, journaux). couts.json repart de zéro avec une
// note de provenance : la copie ne refait pas les dépenses de l'original (musique, images) et ne les recompte pas.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { format as schemaFormat } from "./film/schema";
import { lireCouts } from "./couts";

const EXCLUS = new Set(["film.mp4", "rendus", "exports", "rendu.json", "planche.png", "vignette.jpg", "images-controle", "lint.json", "film.srt", "film.vtt", "couts.json", "node_modules"]);

export function copierFilm(source: string, cible: string, o: { format?: string } = {}): void {
  if (!existsSync(join(source, "storyboard.json"))) throw new Error(`pas de storyboard.json dans ${source}`);
  if (existsSync(cible)) throw new Error(`${cible} existe déjà : choisir un autre nom`);
  const format = o.format === undefined ? undefined : schemaFormat.safeParse(o.format);
  if (format && !format.success) throw new Error(`format « ${o.format} » inconnu : 16:9, 4:5, 1:1 ou 9:16`);
  cpSync(source, cible, {
    recursive: true,
    filter: (f) => {
      const rel = relative(source, f);
      if (!rel) return true;
      const [tete] = rel.split(/[\\/]/);
      return !EXCLUS.has(tete) && !/^log-.*\.txt$/.test(tete) && rel !== join("libres", ".essais") && !rel.startsWith(join("libres", ".essais") + "/");
    },
  });
  const poser = (n: string) => {
    const p = join(cible, n);
    if (!existsSync(p) || !format) return;
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), format: format.data }, null, 2));
  };
  poser("storyboard.json");
  poser("projet.json");
  const origine = lireCouts(source);
  const avant = origine.postes;
  const somme = (devise: string) => avant.filter((p) => p.devise === devise).reduce((s, p) => s + p.cout, 0);
  const depenses = [...new Set(avant.map((p) => p.devise))].map((d) => `${somme(d).toFixed(2).replace(".", ",")} ${d}`).join(" et ") || "aucune";
  // Copie d'une copie : la provenance de la source (son original et ses dépenses) reste au bout de la chaîne.
  const chaine = origine.provenance ? ` ; la source était elle-même une ${origine.provenance}` : "";
  writeFileSync(join(cible, "couts.json"), JSON.stringify({
    provenance: `copie de ${basename(source)} le ${new Date().toISOString().slice(0, 10)} ; dépenses de l'original (${depenses}) non recomptées ici${chaine}`,
    postes: [],
  }, null, 2));
}
