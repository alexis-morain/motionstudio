// Catalogue des musiques : musiques/musiques.json, modifiable sans toucher au code
// (ajouter une piste = déposer le fichier dans musiques/ et une entrée ici). Aucune n'est utilisée sans --musique.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { RACINE } from "./chemins";

const piste = z.object({
  titre: z.string().min(1),
  fichier: z.string().min(1),
  credit: z.string().min(1).describe("Crédit exigé par la licence, reporté dans CREDITS.txt"),
  caractere: z.string().default(""),
  source: z.string().default("").describe("URL de téléchargement, vide pour une piste fournie à la main"),
});
const catalogue = z.record(z.string(), piste);

export type Piste = z.infer<typeof piste>;
export const DOSSIER_MUSIQUES = join(RACINE, "musiques");

export function lireMusiques(brut: unknown = JSON.parse(readFileSync(join(DOSSIER_MUSIQUES, "musiques.json"), "utf8"))): Record<string, Piste> {
  const mauvais = Object.keys((brut ?? {}) as object).filter((k) => !/^[a-z0-9-]+$/.test(k));
  if (mauvais.length) throw new Error(`musiques.json invalide : nom de piste « ${mauvais.join(", ")} », en minuscules, chiffres et tirets`);
  const r = catalogue.safeParse(brut);
  if (!r.success) throw new Error(`musiques.json invalide :\n${z.prettifyError(r.error)}`);
  return r.data;
}
