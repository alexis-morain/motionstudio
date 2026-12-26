// Doublage (lot 3.3) : traduire un film sans toucher à ses durées. Claude reçoit les textes de chaque scène (champs de texte
// de chaque type, voix off, props des scènes libres) avec la longueur permise (15 % près), rend la traduction en JSON ;
// des contrôles purs la valident (scènes, longueurs, nombres, mot-clé, schéma), sinon le refus est renvoyé au modèle
// (3 essais, comme genererStoryboard). La synthèse des voix, le contrôle de mise en page et le rendu restent à l'appelant.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { z } from "zod";
import { film as schemaFilm, type Film, type Scene } from "../film/schema";
import { storyboardMarkdown } from "../storyboard/markdown";
import { choisirClaude, commeClaude, type Claude } from "../claude";
import { oublierAppels } from "../claude/plafond";
import { traduireAvec, type Appel } from "./traduire";
import { estTravailDesCouts, noterCouts, reglerAppel, type LigneCout } from "../couts";
import { langueDepuis, LANGUES, type Langue } from "./langue";

export { appliquerTraduction, controlerTraduction, messageRefus, type Appel, type Traductions } from "./traduire";
export { bornesLongueur, extraireTextes, extraireTextesScene, TOLERANCE_LONGUEUR, type Slot } from "./textes";
export { promptTraduction } from "../prompts/doublage";

export async function traduireFilm(f: Film, source: Langue, cible: Langue, appel?: Appel | Claude,
  noter?: (l: Omit<LigneCout, "date">) => void): Promise<Film> {
  return traduireAvec(commeClaude(appel ?? choisirClaude()), f, source, cible, noter);
}

// Ce qui ne suit pas le film dans sa copie : rendus, voix synthétisées (elles changent de langue), coûts, journal.
const NON_COPIES = new Set(["demandes.json", "variantes.json", "directions.json", "pack", "exports", "film.mp4", "voix", "vignette.jpg", "rendu.json", "lint.json", "planche.png", "couts.json", "travail.log", "CREDITS.txt", "sous-titres.srt", "sous-titres.vtt"]);

function lireJson(fichier: string): Record<string, unknown> {
  return existsSync(fichier) ? JSON.parse(readFileSync(fichier, "utf8")) : {};
}

export async function doublerFilm(dossierSource: string, dossierCible: string, cible: Langue, appel?: Appel | Claude, options: { voixOff?: Film["voixOff"] } = {}): Promise<Film> {
  if (existsSync(dossierCible)) throw new Error(`${dossierCible} existe déjà : choisis un autre dossier pour la version ${LANGUES[cible].nom}`);
  const brut = JSON.parse(readFileSync(join(dossierSource, "storyboard.json"), "utf8"));
  const lu = schemaFilm.safeParse(brut);
  if (!lu.success) throw new Error(`storyboard.json invalide :\n${z.prettifyError(lu.error)}`);
  const projet = lireJson(join(dossierSource, "projet.json"));
  const etude = lireJson(join(dossierSource, "etude.json"));
  const source = langueDepuis(String(projet.langue ?? etude.langue ?? "fr")) ?? "fr";
  if (source === cible) throw new Error(`le film est déjà en ${LANGUES[cible].nom}`);

  // Coûts de la traduction : notés dans la copie, une fois écrite (couts.json de l'original ne la suit pas).
  const lignes: Omit<LigneCout, "date">[] = [];
  let traduit: Film;
  try {
    traduit = await traduireFilm(lu.data, source, cible, appel ?? choisirClaude(dossierSource), (l) => lignes.push(l));
  } catch (e) {
    // Pas de copie : les essais refusés ont quand même coûté, l'original les garde.
    noterCouts(dossierSource, ...lignes);
    throw e;
  }
  const final: Film = options.voixOff !== undefined ? { ...traduit, voixOff: options.voixOff } : traduit;

  const racine = resolve(dossierSource);
  cpSync(racine, resolve(dossierCible), {
    recursive: true,
    filter: (chemin) => { const r = relative(racine, chemin); return r === "" || r.includes("/") || (!NON_COPIES.has(basename(r)) && !estTravailDesCouts(r)); },
  });
  writeFileSync(join(dossierCible, "storyboard.json"), JSON.stringify(final, null, 2));
  writeFileSync(join(dossierCible, "STORYBOARD.md"), storyboardMarkdown(final, []));
  noterCouts(dossierCible, ...lignes);
  oublierAppels(lignes);
  for (const { appelPaye } of lignes) if (appelPaye) reglerAppel(dossierSource, appelPaye, null);
  writeFileSync(join(dossierCible, "projet.json"), JSON.stringify({ ...projet, langue: cible, ...(options.voixOff !== undefined ? { voixOff: options.voixOff } : {}) }, null, 2));
  return final;
}
