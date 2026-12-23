// La fiche de référence par la branche Claude du projet (Claude Code : images lues par Read ; clé ou Worker : images jointes).
import { appelerEtNoter, choisirClaude, commeClaude, type AppelTexte, type Claude } from "../claude";
import type { PlanImage } from "./coupes";
import { extraireFiche, type Fiche } from "./fiche";

export async function analyserReference(plans: PlanImage[], appel?: Claude | AppelTexte, dossier?: string): Promise<Fiche> {
  const claude = commeClaude(appel ?? choisirClaude(dossier));
  return extraireFiche(await appelerEtNoter(claude, "fiche", { plans }, { dossier, quoi: "fiche du film de référence" }));
}
