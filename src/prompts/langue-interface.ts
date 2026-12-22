// Langue de l'interface dans les prompts (lot 1.4). Les consignes restent en français ; seuls les textes que Claude
// adresse à l'utilisateur (fiche, relecture, raison d'une simplification, métadonnées de bibliothèque) sont demandés
// dans la langue de l'interface. Sans langue ou en français, le prompt est celui d'avant, à l'octet près. Pur.
import { LANGUES_INTERFACE, type LangueInterface } from "../i18n/langue";

export type AvecLangueInterface = { langueInterface?: LangueInterface };

const NOMS: Record<LangueInterface, string> = { fr: "français", en: "anglais" };

/** Consigne à ajouter quand l'interface n'est pas en français, sinon rien. `quoi` : ce qui est à écrire dans cette langue. */
export function consigneLangue(l: LangueInterface | undefined, quoi: string): string {
  return langueValide(l) && l !== "fr" ? `\n${quoi} en ${NOMS[l]} : c'est la langue de l'utilisateur qui les lira.` : "";
}

export const langueValide = (l: unknown): l is LangueInterface => (LANGUES_INTERFACE as readonly unknown[]).includes(l);

/** Données d'une route venues de l'app ou du service : une langue autre que fr ou en est retirée (prompt français). */
export function sansLangueInvalide<T>(donnees: T): T {
  if (!donnees || typeof donnees !== "object" || !("langueInterface" in donnees)) return donnees;
  const d = donnees as T & { langueInterface?: unknown };
  if (langueValide(d.langueInterface)) return donnees;
  const { langueInterface: _, ...reste } = d;
  return reste as T;
}
