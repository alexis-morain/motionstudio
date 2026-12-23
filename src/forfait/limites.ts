// Limites d'un forfait (lot 1.3), portées par le jeton de forfait signé par le Worker. Projet libre (22/12/2026) : le
// moteur, l'app et le studio web ne les lisent plus ; seul le service facultatif (service/) s'en sert encore. Pur.
export const FORMATS_FILM = ["16:9", "4:5", "1:1", "9:16"] as const;
export const QUALITES_FILM = ["720p", "1080p", "4k"] as const;
export type FormatFilm = (typeof FORMATS_FILM)[number];
export type QualiteFilm = (typeof QUALITES_FILM)[number];

export type Limites = {
  forfait: string; // identifiant du forfait (decouverte, perso, solo, pro, studio)
  filigrane: boolean;
  dureeMaxSecondes: number;
  marques: number | null; // null : sans limite
  lots: boolean;
  formats: FormatFilm[];
  qualites: QualiteFilm[];
  qualiteMaximale: boolean; // capture HTML-in-canvas, « qualité maximale (export définitif) »
};

export const FORFAIT_GRATUIT = "decouverte";

// Forfait gratuit du service (« Découverte », décision 10 du 8/12). Le Worker les reprend (service/src/config.ts).
export const LIMITES_DECOUVERTE: Limites = {
  forfait: FORFAIT_GRATUIT, filigrane: true, dureeMaxSecondes: 30, marques: 0, lots: false,
  formats: ["16:9", "9:16"], qualites: ["720p"], qualiteMaximale: false,
};

const tableau = <T extends string>(x: unknown, permis: readonly T[]): T[] | null =>
  Array.isArray(x) && x.every((v) => permis.includes(v)) ? (x as T[]) : null;

/** Limites lues d'un contenu de jeton ; null si une valeur manque ou sort de son domaine. */
export function lireLimites(x: unknown): Limites | null {
  if (!x || typeof x !== "object") return null;
  const l = x as Record<string, unknown>;
  const formats = tableau(l.formats, FORMATS_FILM);
  const qualites = tableau(l.qualites, QUALITES_FILM);
  if (typeof l.forfait !== "string" || !/^[a-z0-9-]{1,40}$/.test(l.forfait) || typeof l.filigrane !== "boolean") return null;
  if (typeof l.dureeMaxSecondes !== "number" || !(l.dureeMaxSecondes > 0)) return null;
  if (!(l.marques === null || (Number.isInteger(l.marques) && (l.marques as number) >= 0))) return null;
  if (typeof l.lots !== "boolean" || typeof l.qualiteMaximale !== "boolean" || !formats?.length || !qualites?.length) return null;
  return { forfait: l.forfait, filigrane: l.filigrane, dureeMaxSecondes: l.dureeMaxSecondes, marques: l.marques as number | null, lots: l.lots,
    formats, qualites, qualiteMaximale: l.qualiteMaximale };
}
