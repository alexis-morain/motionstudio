// Règle du rendu (lot 1.3, devenue libre le 22/12/2026) : une seule fonction décide du filigrane et des limites pour le
// rendu serveur, le rendu web (CLI et studio web) et les exports. Dans le projet libre, elle rend toujours « sans
// filigrane, sans limite ». Les limites du gratuit (LIMITES_DECOUVERTE) ne servent plus qu'au code facultatif de service/.
import { FORFAIT_GRATUIT, FORMATS_FILM, QUALITES_FILM, type FormatFilm, type Limites, type QualiteFilm } from "./limites";

// Forfait gratuit (« Découverte », décision 10 du 8/12 : 10 crédits offerts, filigrane). Valeurs provisoires du plan
// (section 7 : 720p, 30 s) ; formats choisis ici : paysage et vertical. Le Worker les reprend (service/src/config.ts).
export const LIMITES_DECOUVERTE: Limites = {
  forfait: FORFAIT_GRATUIT, filigrane: true, dureeMaxSecondes: 30, marques: 0, lots: false,
  formats: ["16:9", "9:16"], qualites: ["720p"], qualiteMaximale: false,
};
// Projet libre : rien n'est limité.
export const LIMITES_SANS_FORFAIT: Limites = {
  forfait: "libre", filigrane: false, dureeMaxSecondes: Number.MAX_SAFE_INTEGER, marques: null, lots: true,
  formats: [...FORMATS_FILM], qualites: [...QUALITES_FILM], qualiteMaximale: true,
};

export type ContexteForfait = {
  public?: boolean; // version publique ou essais : sans effet sur la décision, gardé pour les appelants
  jeton?: string | null;
  clePublique?: string | null;
  modeClaude?: string;
  appareil?: string | null;
  dateVue?: string | null;
};
export type Decision = { filigrane: boolean; limites: Limites; raison: string; dateVue?: string };

/**
 * Projet libre : le rendu n'a ni filigrane ni limite, quel que soit le contexte (moteur lancé depuis les sources,
 * app, studio web, version publique). Le contexte est ignoré ; la fonction reste asynchrone pour les appelants.
 */
export async function decisionForfait(_c: ContexteForfait = {}, _maintenant = new Date()): Promise<Decision> {
  return { filigrane: false, limites: LIMITES_SANS_FORFAIT, raison: "projet libre, sans limite" };
}

const RANG: Record<QualiteFilm, number> = { "720p": 0, "1080p": 1, "4k": 2 };

export type DemandeRendu = { format: FormatFilm; qualite: QualiteFilm; duree: number; captureHtml?: boolean };
export type Application = { qualite: QualiteFilm; refus: string[]; notes: string[] };

/**
 * La demande de rendu passée au forfait : la qualité est ramenée à la meilleure permise (sans refuser le rendu) ; un
 * format, une durée ou la qualité maximale hors forfait sont refusés, raison en clair.
 */
export function appliquerForfait(l: Limites, d: DemandeRendu): Application {
  const refus: string[] = [];
  const notes: string[] = [];
  let qualite = d.qualite;
  if (!l.qualites.includes(qualite)) {
    const permises = [...l.qualites].sort((a, b) => RANG[a] - RANG[b]);
    qualite = [...permises].reverse().find((q) => RANG[q] <= RANG[d.qualite]) ?? permises[0];
    notes.push(`forfait ${l.forfait} : rendu en ${qualite} (${d.qualite} demandé)`);
  }
  if (!l.formats.includes(d.format)) refus.push(`le forfait ${l.forfait} ne rend pas le format ${d.format} (formats : ${l.formats.join(", ")})`);
  if (d.duree > l.dureeMaxSecondes) refus.push(`film de ${Math.round(d.duree)} s : le forfait ${l.forfait} s'arrête à ${l.dureeMaxSecondes} s`);
  if (d.captureHtml && !l.qualiteMaximale) refus.push(`la qualité maximale (export définitif) n'est pas dans le forfait ${l.forfait}`);
  return { qualite, refus, notes };
}

/** Lots et kits de marque, vérifiés par le moteur avant de lancer le travail. */
export function verifierDemandesLocales(l: Limites, d: { lot?: boolean; marques?: number }): string[] {
  const refus: string[] = [];
  if (d.lot && !l.lots) refus.push(`les lots ne sont pas dans le forfait ${l.forfait}`);
  if (d.marques !== undefined && l.marques !== null && d.marques > l.marques) refus.push(`le forfait ${l.forfait} permet ${l.marques} marque(s) ; ${d.marques} demandée(s)`);
  return refus;
}
