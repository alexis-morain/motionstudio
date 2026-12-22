// Rendu du studio web dans un cadre isolé (retour du checker, lots W3 et W4) : la page du studio, qui porte OPFS, le
// réglage de la sauvegarde et sa session, n'exécute jamais le code d'une scène libre. Elle ouvre la page de rendu
// (ui/rendu, `?isole=1`) dans une iframe `sandbox="allow-scripts"` sans `allow-same-origin` (origine opaque : ni
// OPFS, ni stockage local, ni cookies, ni nouvelle fenêtre), lui passe les fichiers du film en données et reçoit le
// MP4. Pur : partagé par la page du studio, le cadre et le serveur de fichiers (CSP).
import type { CatalogueBruitages } from "../film/preparation";
import type { BilanSon } from "./son";
import type { Correction } from "./couleur";
import { lireLigneLint, type LigneLint } from "../film/lint-lecture";

export const CHEMIN_RENDU_ISOLE = "/rendu/";

// Origine du cadre de rendu (second retour du checker) : une vraie origine, distincte de celle du studio. Sans origine
// (sandbox sans allow-same-origin), le cadre ne pouvait pas annuler sa propre navigation (l'API Navigation est coupée
// pour une origine opaque) et une scène sortait les données du film par `location.href`. Une autre origine garde le
// cadre hors d'atteinte du stockage du studio (OPFS, stockage local, service worker) tout en lui laissant cette garde.
// En local : localhost et 127.0.0.1 l'un pour l'autre ; en ligne : sous-domaine `rendu.` (lot W9). null : pas d'autre
// origine possible, le studio refuse de rendre.
export function origineDuCadre(adresse: { protocol: string; hostname: string; port: string }): string | null {
  const port = adresse.port ? `:${adresse.port}` : "";
  if (adresse.hostname === "localhost") return `${adresse.protocol}//127.0.0.1${port}`;
  if (adresse.hostname === "127.0.0.1") return `${adresse.protocol}//localhost${port}`;
  if (/^[a-z0-9.-]+$/.test(adresse.hostname) && !adresse.hostname.startsWith("rendu.")) return `${adresse.protocol}//rendu.${adresse.hostname}${port}`;
  return null;
}
export const DELAI_PRET_MS = 30_000;
// Rendu sans fin (second retour du checker) : aucune progression pendant ce délai, ou rendu plus long que le délai
// global (20 s de calcul par seconde de film, 5 min au moins) : échec clair, cadre retiré.
export const DELAI_SANS_PROGRES_MS = 30_000;
export const delaiGlobalMs = (secondesDeFilm: number) => Math.max(300_000, Math.round(secondesDeFilm * 20_000));

// Jeton du rendu (second retour du checker) : tiré par la page du studio, passé au code de rendu du cadre avec la
// demande, renvoyé avec « fini ». Une scène qui forge un « fini » (parent atteint par le DOM) ne le connaît pas.
export function tirerJeton(): string {
  const o = crypto.getRandomValues(new Uint8Array(24));
  return [...o].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// MP4 plausible : première boîte « ftyp », une boîte « moov », taille non ridicule.
export function videoPlausible(v: ArrayBuffer): boolean {
  if (v.byteLength < 1024) return false;
  const o = new Uint8Array(v);
  const type = (i: number) => String.fromCharCode(o[i], o[i + 1], o[i + 2], o[i + 3]);
  if (type(4) !== "ftyp") return false;
  const d = new DataView(v);
  // Boîtes de premier niveau : taille puis type ; on les parcourt jusqu'à trouver moov.
  for (let i = 0; i + 8 <= o.length;) {
    let taille = d.getUint32(i);
    if (taille === 1 && i + 16 <= o.length) taille = Number(d.getBigUint64(i + 8));
    if (type(i + 4) === "moov") return true;
    if (taille < 8) return false;
    i += taille;
  }
  return false;
}

export type DemandeIsolee = {
  jeton: string;
  textes: Record<string, string>; // storyboard.json, code des scènes libres, clics des enregistrements
  fichiers: Record<string, ArrayBuffer>; // médias du film
  bruitages: Record<string, ArrayBuffer>; // sons du catalogue joués par le film
  catalogue: CatalogueBruitages | null;
  qualite: "720p" | "1080p" | "4k";
  captureHtml?: boolean;
  durcir?: boolean; // compte gratuit (lot 1.3) : intrinsèques gelés avant les scènes ; le filigrane est posé par le studio
};
// Aperçu d'une scène libre (lot W7) : images fixes du film d'aperçu (la scène seule), en PNG, et erreurs de la scène.
export type DemandeImages = { jeton: string; textes: Record<string, string>; fichiers: Record<string, ArrayBuffer>; images: number[] };
export const IMAGES_MAX = 12;
// Contrôle de mise en page (finitions web) : les images de contrôle de chaque scène (controlesParScene), mesurées par
// la sonde ; `filigrane` : forfait gratuit, la sonde vérifie qu'aucun texte ne passe sous le filigrane posé ensuite.
export type DemandeControle = { jeton: string; textes: Record<string, string>; fichiers: Record<string, ArrayBuffer>; filigrane: boolean };
export type VersRendu = { ms: "rendre"; demande: DemandeIsolee } | { ms: "images"; demande: DemandeImages } | { ms: "controle"; demande: DemandeControle };
// `lint` / `mesures` : ce que la sonde a mesuré (une ligne par image contrôlée), relu par lireLigneLint.
export type DuRendu =
  | { ms: "pret" }
  | { ms: "progres"; etape: string; progression: number }
  | { ms: "fini"; jeton: string; video: ArrayBuffer; son: BilanSon | null; couleur: Correction | null; secondes: { rendu: number; son: number }; lint: LigneLint[] }
  | { ms: "images"; jeton: string; images: ArrayBuffer[]; erreurs: string[]; lint: LigneLint[] }
  | { ms: "controle"; jeton: string; mesures: LigneLint[]; erreurs: string[]; ignorees: number }
  | { ms: "erreur"; erreur: string };
export const MESURES_MAX = 600;
const lireMesures = (x: unknown): LigneLint[] => (Array.isArray(x) ? x.slice(0, MESURES_MAX).map(lireLigneLint).filter((m): m is LigneLint => !!m) : []);

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const tamponsSeulement = (x: unknown) => objet(x) && Object.values(x).every((v) => v instanceof ArrayBuffer);
const textesSeulement = (x: unknown) => objet(x) && Object.values(x).every((v) => typeof v === "string");

// Message reçu par le cadre, de la page du studio seulement (le cadre vérifie `event.source === parent`).
export function lireVersRendu(x: unknown): VersRendu | null {
  if (objet(x) && x.ms === "controle" && objet(x.demande)) {
    const d = x.demande;
    if (!textesSeulement(d.textes) || !tamponsSeulement(d.fichiers) || typeof d.jeton !== "string" || !/^[0-9a-f]{48}$/.test(d.jeton)) return null;
    return { ms: "controle", demande: { jeton: d.jeton, textes: d.textes as Record<string, string>, fichiers: d.fichiers as Record<string, ArrayBuffer>, filigrane: d.filigrane === true } };
  }
  if (objet(x) && x.ms === "images" && objet(x.demande)) {
    const d = x.demande;
    if (!textesSeulement(d.textes) || !tamponsSeulement(d.fichiers) || typeof d.jeton !== "string" || !/^[0-9a-f]{48}$/.test(d.jeton)) return null;
    if (!Array.isArray(d.images) || !d.images.length || d.images.length > IMAGES_MAX || !d.images.every((n) => Number.isInteger(n) && n >= 0 && n < 100_000)) return null;
    return { ms: "images", demande: { jeton: d.jeton, textes: d.textes as Record<string, string>, fichiers: d.fichiers as Record<string, ArrayBuffer>, images: d.images as number[] } };
  }
  if (!objet(x) || x.ms !== "rendre" || !objet(x.demande)) return null;
  const d = x.demande;
  if (!textesSeulement(d.textes) || !tamponsSeulement(d.fichiers) || !tamponsSeulement(d.bruitages)) return null;
  if (!["720p", "1080p", "4k"].includes(String(d.qualite)) || typeof d.jeton !== "string" || !/^[0-9a-f]{48}$/.test(d.jeton)) return null;
  return { ms: "rendre", demande: { jeton: d.jeton, textes: d.textes as Record<string, string>, fichiers: d.fichiers as Record<string, ArrayBuffer>, bruitages: d.bruitages as Record<string, ArrayBuffer>,
    catalogue: objet(d.catalogue) ? (d.catalogue as CatalogueBruitages) : null, qualite: d.qualite as DemandeIsolee["qualite"], captureHtml: d.captureHtml === true, durcir: d.durcir === true } };
}

// Message reçu du cadre : le code d'une scène peut poster ce qu'il veut ; seuls ces messages passent, réduits.
export function lireDuRendu(x: unknown): DuRendu | null {
  if (!objet(x)) return null;
  if (x.ms === "pret") return { ms: "pret" };
  if (x.ms === "progres" && typeof x.etape === "string" && typeof x.progression === "number") return { ms: "progres", etape: x.etape.slice(0, 40), progression: Math.max(0, Math.min(1, x.progression)) };
  if (x.ms === "erreur" && typeof x.erreur === "string") return { ms: "erreur", erreur: x.erreur.slice(0, 2000) };
  if (x.ms === "images" && typeof x.jeton === "string" && Array.isArray(x.images) && x.images.length <= IMAGES_MAX && x.images.every((i) => i instanceof ArrayBuffer)
    && Array.isArray(x.erreurs) && x.erreurs.every((e) => typeof e === "string")) {
    return { ms: "images", jeton: x.jeton.slice(0, 64), images: x.images as ArrayBuffer[], erreurs: (x.erreurs as string[]).slice(0, 20).map((e) => e.slice(0, 2000)), lint: lireMesures(x.lint) };
  }
  if (x.ms === "controle" && typeof x.jeton === "string" && Array.isArray(x.mesures) && Array.isArray(x.erreurs) && x.erreurs.every((e) => typeof e === "string")) {
    return { ms: "controle", jeton: x.jeton.slice(0, 64), mesures: lireMesures(x.mesures), erreurs: (x.erreurs as string[]).slice(0, 20).map((e) => e.slice(0, 2000)),
      ignorees: Number.isInteger(x.ignorees) ? Math.max(0, x.ignorees as number) : 0 };
  }
  if (x.ms === "fini" && typeof x.jeton === "string" && x.video instanceof ArrayBuffer && objet(x.secondes)) {
    return { ms: "fini", jeton: x.jeton.slice(0, 64), video: x.video, son: objet(x.son) ? (x.son as BilanSon) : null, couleur: objet(x.couleur) ? (x.couleur as Correction) : null,
      secondes: { rendu: Number(x.secondes.rendu) || 0, son: Number(x.secondes.son) || 0 }, lint: lireMesures(x.lint) };
  }
  return null;
}

// Page du cadre : aucune connexion hors de ses propres fichiers (et de l'événement d'usage de la licence Remotion),
// médias en données, `sandbox allow-scripts` aussi dans l'en-tête (la page reste sans origine même ouverte seule).
export const TELEMETRIE_REMOTION = "https://www.remotion.pro/api/track/register-usage-point";
export function politiqueRenduIsole(origine: string): string {
  const ici = `${origine}${CHEMIN_RENDU_ISOLE}`;
  return [
    "default-src 'none'",
    `script-src ${ici} 'unsafe-eval' 'wasm-unsafe-eval'`,
    `worker-src ${ici} blob:`,
    `connect-src ${ici} blob: data: ${TELEMETRIE_REMOTION}`,
    "img-src blob: data:",
    "media-src blob: data:",
    "font-src blob: data:",
    "style-src 'unsafe-inline'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // allow-same-origin : le cadre garde sa propre origine (autre que celle du studio, origineDuCadre), d'où la garde
    // de navigation ; jamais servi sur l'origine du studio (le studio le vérifie avant de l'ouvrir).
    "sandbox allow-scripts allow-same-origin",
  ].join("; ");
}

// CSP de base de la page du studio web (lot W6, retour du checker) : pas d'encadrement par un autre site, pas de <base>
// ni de formulaire vers ailleurs. Scripts et connexions ne sont pas restreints ici (service d'une autre origine).
export const POLITIQUE_STUDIO = "frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
