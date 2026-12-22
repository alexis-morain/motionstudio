// Grille de prix et de forfaits (lot 1.1, plan section 7 « Proposition chiffrée »). UNE SEULE SOURCE, lue par le Worker
// (service/src/config.ts : forfaits, crédits versés, places, Stripe), par les pages (/v1/grille) et par le studio
// (écran « Abonnement »). Pur, sans dépendance au Worker, pour que le moteur, le studio et le service l'importent.
//
// PROVISOIRE : la grille est revue après la bêta (décision 9 du 8/12). Tout chiffre ci-dessous peut changer ; rien
// d'autre dans le code ne doit recopier un prix, un nombre de crédits ou une limite : lire ce fichier.
// Prix en euros HORS TAXES (Managed Payments ajoute la TVA du pays du client). Pas de frais cachés : prix affiché = prix HT.
import { LIMITES_DECOUVERTE } from "./decision";
import type { Limites } from "./limites";

export const GRILLE_PROVISOIRE = true;
export const GRILLE_DATE = "2026-12-15"; // dernière écriture de cette grille
export const DEVISE = "EUR";
export const PRIX_HORS_TAXES = true;
/** Jours gardés après la fin d'une période payée avant de suspendre le forfait (retard de webhook, nouvelle tentative de carte). */
export const GRACE_JOURS = 5;

const TOUS_FORMATS: Limites["formats"] = ["16:9", "4:5", "1:1", "9:16"];
const PAYANT = { filigrane: false, dureeMaxSecondes: 120, formats: TOUS_FORMATS, qualites: ["720p", "1080p", "4k"] as Limites["qualites"], qualiteMaximale: true };

export type FormeForfait = {
  nom: string;
  nomEn: string;
  prixMoisEuros: number;
  creditsMois: number; // crédits versés à chaque facture payée (0 : aucun)
  limites: Limites;
  // Places par compte, en Mo, PROVISOIRES (plan 11.6 : « une limite de place par compte est à fixer avec la grille de prix »).
  // Un projet web pèse 15 à 40 Mo ; R2 coûte environ 0,015 $ par Go et par mois, donc le pire cas (Studio, 100 Go) est
  // à 1,5 $ par mois pour un abonnement à 129 €.
  placeSauvegardeMo: number; // projets web sauvegardés (service/src/projets.ts)
  placePartagesMo: number; // films partagés et dossiers de travail envoyés (service/src/partages.ts)
};

export const FORFAITS_GRILLE: Record<string, FormeForfait> = {
  decouverte: { nom: "Découverte", nomEn: "Discovery", prixMoisEuros: 0, creditsMois: 0, limites: LIMITES_DECOUVERTE, placeSauvegardeMo: 1000, placePartagesMo: 200 },
  perso: { nom: "Perso (apporte ton Claude)", nomEn: "Personal (bring your Claude)", prixMoisEuros: 12, creditsMois: 30,
    limites: { forfait: "perso", marques: 1, lots: false, ...PAYANT }, placeSauvegardeMo: 5_000, placePartagesMo: 2_000 },
  solo: { nom: "Solo", nomEn: "Solo", prixMoisEuros: 19, creditsMois: 100,
    limites: { forfait: "solo", marques: 1, lots: false, ...PAYANT }, placeSauvegardeMo: 10_000, placePartagesMo: 2_000 },
  pro: { nom: "Pro", nomEn: "Pro", prixMoisEuros: 49, creditsMois: 300,
    limites: { forfait: "pro", marques: 3, lots: true, ...PAYANT }, placeSauvegardeMo: 30_000, placePartagesMo: 5_000 },
  studio: { nom: "Studio", nomEn: "Studio", prixMoisEuros: 129, creditsMois: 900,
    limites: { forfait: "studio", marques: null, lots: true, ...PAYANT }, placeSauvegardeMo: 100_000, placePartagesMo: 20_000 },
};

/** Forfaits vendus (tout sauf le gratuit), du moins cher au plus cher. */
export const FORFAITS_PAYANTS = Object.keys(FORFAITS_GRILLE).filter((f) => FORFAITS_GRILLE[f].prixMoisEuros > 0).sort((a, b) => FORFAITS_GRILLE[a].prixMoisEuros - FORFAITS_GRILLE[b].prixMoisEuros);

/** Recharge ponctuelle : crédits en plus, valables 12 mois (l'expiration n'est PAS appliquée dans cette version, voir docs/sessions/lot-stripe.md). */
export const RECHARGE = { id: "recharge", prixEuros: 12, credits: 50, validiteMois: 12 } as const;

/** Offres qu'on peut acheter : un forfait payant ou la recharge. */
export const OFFRES = [...FORFAITS_PAYANTS, RECHARGE.id] as const;
export const estOffre = (o: unknown): o is string => typeof o === "string" && (OFFRES as readonly string[]).includes(o);

/** Rang d'un forfait par son prix (montée / descente) ; inconnu : -1. */
export const rangForfait = (f: string) => (Object.hasOwn(FORFAITS_GRILLE, f) ? FORFAITS_GRILLE[f].prixMoisEuros : -1);

/** Ce que lisent les pages et le studio (GET /v1/grille) : prix, crédits, limites, avec la mention « provisoire ». */
export type GrilleLue = {
  provisoire: boolean; date: string; devise: string; horsTaxes: boolean;
  forfaits: { id: string; nom: string; nomEn: string; prixMoisEuros: number; creditsMois: number; limites: Limites; placeSauvegardeMo: number; placePartagesMo: number }[];
  recharge: { id: string; prixEuros: number; credits: number; validiteMois: number };
};
export function grillePublique(): GrilleLue {
  return {
    provisoire: GRILLE_PROVISOIRE, date: GRILLE_DATE, devise: DEVISE, horsTaxes: PRIX_HORS_TAXES,
    forfaits: Object.entries(FORFAITS_GRILLE).map(([id, f]) => ({ id, ...f })),
    recharge: { ...RECHARGE },
  };
}
