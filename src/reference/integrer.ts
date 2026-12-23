// Film de référence posé sur un projet (lot 5.6) : vidéo rangée dans reference/, plans détectés, fiche écrite par
// Claude (reference.md pour Alexis, fiche.json pour le storyboard, qui suit l'ordre et le rythme des plans).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { detecterPlans } from "./coupes";
import { analyserReference } from "./analyser";
import { consigneStoryboard, ficheEnMarkdown, type Fiche } from "./fiche";
import { preparerReference } from "./telecharger";
import type { AppelTexte, Claude } from "../claude";

export async function poserReference(dossier: string, source: string, appel?: Claude | AppelTexte): Promise<Fiche> {
  const d = resolve(dossier);
  const video = preparerReference(source, d);
  const plans = await detecterPlans(video, join(d, "reference", "images"));
  console.log(`référence : ${plans.length} plan(s) détecté(s)`);
  const fiche = await analyserReference(plans, appel, d);
  writeFileSync(join(d, "reference", "fiche.json"), JSON.stringify(fiche, null, 2));
  writeFileSync(join(d, "reference", "reference.md"), ficheEnMarkdown(fiche));
  return fiche;
}

// Fiche du film de référence du projet, s'il en a un : elle entre dans les données du storyboard.
export function lireFicheReference(dossier: string): Fiche | null {
  const f = join(dossier, "reference", "fiche.json");
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Fiche) : null;
}

// Consigne à ajouter au prompt du storyboard quand le projet a une référence.
export function consigneReference(dossier: string): string {
  const f = lireFicheReference(dossier);
  return f ? consigneStoryboard(f) : "";
}
