// Catalogue des bruitages : bruitages/bruitages.json (fichiers WAV hors git, remplis par `bun scripts/bruitages.ts`).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { RACINE } from "./chemins";

export const NATURES_BRUITAGE = ["whoosh", "impact", "clic", "pop", "montee"] as const;
export type NatureBruitage = (typeof NATURES_BRUITAGE)[number];

const son = z.object({
  titre: z.string().min(1),
  fichier: z.string().min(1),
  nature: z.enum(NATURES_BRUITAGE),
  licence: z.literal("CC0"),
  source: z.string().min(1).describe("URL de téléchargement, ou « synthese » quand scripts/bruitages.ts le fabrique avec ffmpeg"),
  duree: z.number().positive().describe("Secondes, mise à jour par scripts/bruitages.ts"),
});
const catalogue = z.record(z.string(), son);

export type Bruitage = z.infer<typeof son>;
export const DOSSIER_BRUITAGES = join(RACINE, "bruitages");

export function lireBruitages(brut: unknown = JSON.parse(readFileSync(join(DOSSIER_BRUITAGES, "bruitages.json"), "utf8"))): Record<string, Bruitage> {
  const mauvais = Object.keys((brut ?? {}) as object).filter((k) => !/^[a-z0-9-]+$/.test(k));
  if (mauvais.length) throw new Error(`bruitages.json invalide : nom de son « ${mauvais.join(", ")} », en minuscules, chiffres et tirets`);
  const r = catalogue.safeParse(brut);
  if (!r.success) throw new Error(`bruitages.json invalide :\n${z.prettifyError(r.error)}`);
  return r.data;
}
