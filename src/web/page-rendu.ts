// Rendu d'un film depuis sa source de fichiers, dans la page (lots W2 et W3). Même chemin pour le studio web (source
// OPFS) et pour la page pilotée par le CLI et le MCP (source HTTP, `rendrePourLeServeur`) : préparation commune
// (src/film/preparation.ts), médias chargés en blob:, rendu par rendreFilmWeb. Navigateur seulement.
import { preparerFilm, preparerRenduWeb, type CatalogueBruitages, type LecteurFilm } from "../film/preparation";
import { dimensions, dureeFilmImages, type Film } from "../film/schema";
import { dessinerFiligrane, pngFiligrane } from "../film/filigrane-dessin";
import { PREFIXE_LIBRE } from "../libre/prefixe";
import { controleWeb, imagesFixesWeb, rendreFilmWeb, type RenduWeb } from "./rendre";
import { lireLigneLint, type LigneLint } from "../film/lint-commun";
import { ouvrirCanalLint, tirerJetonLint } from "../film/canal-lint";
import { PREFIXE_LINT } from "../film/mise-en-page";

// Bac à sable du rendu web (retour du checker) : une scène libre en erreur (exception, code refusé, ressource ou
// évaluation bloquée par la CSP) fait échouer le rendu, comme au rendu serveur, raison en clair. La scène signale ses
// erreurs dans la console (« MS_LIBRE: ») ; la CSP par l'événement securitypolicyviolation.
export function erreurDeLigne(texte: string): string | null {
  const i = texte.indexOf(PREFIXE_LIBRE);
  if (i < 0) return null;
  try { return String(JSON.parse(texte.slice(i + PREFIXE_LIBRE.length)).erreur); } catch { return texte.slice(i + PREFIXE_LIBRE.length, i + 400); }
}
export function surveillerScenes(quandErreur: () => void) {
  const erreurs: string[] = [];
  const noter = (e: string) => { if (!erreurs.includes(e)) erreurs.push(e); if (erreurs.length === 1) quandErreur(); };
  const log = console.log;
  console.log = (...a: unknown[]) => { const e = erreurDeLigne(a.map(String).join(" ")); if (e) noter(e); log(...a); };
  const csp = (e: SecurityPolicyViolationEvent) => noter(`bloqué par le bac à sable (${e.effectiveDirective}) : ${(e.blockedURI || "code en ligne").slice(0, 200)} ; une scène n'a ni réseau, ni fichier, ni évaluation de code`);
  document.addEventListener("securitypolicyviolation", csp);
  return { erreurs, arreter: () => { console.log = log; document.removeEventListener("securitypolicyviolation", csp); } };
}

// Mesures de la sonde de mise en page pendant un travail (finitions web, retour du checker) : par le canal signé
// (src/film/canal-lint.ts), jeton tiré ici et gardé dans cette fermeture ; la première mesure valide d'une image compte.
// Une ligne « MS_LINT: » écrite dans la console (une scène qui forge « aucun défaut ») est ignorée et comptée.
export function releverLint() {
  const jeton = tirerJetonLint();
  const mesures: LigneLint[] = [];
  const vues = new Set<number>();
  let ignorees = 0;
  const fermer = ouvrirCanalLint(jeton, (m, signe) => {
    const l = signe === jeton ? lireLigneLint(m) : null;
    if (!l) { ignorees++; return; }
    if (vues.has(l.image)) return;
    vues.add(l.image);
    mesures.push(l);
  });
  const log = console.log;
  console.log = (...a: unknown[]) => { if (a.map(String).join(" ").includes(PREFIXE_LINT)) ignorees++; log(...a); };
  return {
    mesures: (): LigneLint[] => mesures.slice(),
    ignorees: () => ignorees,
    arreter: () => { fermer(); console.log = log; if (ignorees) console.warn(`contrôle de mise en page : ${ignorees} ligne(s) non signée(s) ignorée(s)`); },
  };
}

export type QualiteWeb = "720p" | "1080p" | "4k";
export const echelleWeb = (q: QualiteWeb) => (q === "720p" ? 2 / 3 : q === "4k" ? 2 : 1);

export type SourceFilm = LecteurFilm & { blob: (chemin: string) => Promise<Blob | null> };
export type OptionsSource = {
  qualite?: QualiteWeb;
  conteneur?: "mp4" | "webm";
  captureHtml?: boolean;
  transparent?: boolean;
  durcir?: boolean; // compte gratuit (lot 1.3) : intrinsèques gelés avant les scènes
  // Sonde de mise en page pendant le rendu (avertissement, comme le rendu du Mac) ; `filigrane` : forfait gratuit.
  lint?: { filigrane: boolean };
  catalogue: CatalogueBruitages | null;
  bruitage: (fichier: string) => string;
  onProgress?: (p: number) => void;
  onEtape?: (e: "preparation" | "rendu" | "son" | "couleur" | "fini") => void;
  signal?: AbortSignal;
};
export type RenduSource = RenduWeb & { film: Film; ajustements: string[]; lint: LigneLint[]; lintIgnorees: number };

export async function rendreDepuisSource(src: SourceFilm, o: OptionsSource): Promise<RenduSource> {
  o.onEtape?.("preparation");
  const { film, ajustements, fichiers, pistes } = await preparerRenduWeb(src, o.catalogue);
  const urls: Record<string, string> = {};
  const arret = new AbortController();
  o.signal?.addEventListener("abort", () => arret.abort());
  // Première erreur de scène : rendu arrêté 2 s plus tard (le temps que d'autres raisons arrivent), comme au serveur.
  const surveillance = surveillerScenes(() => setTimeout(() => arret.abort(), 2000));
  const sonde = releverLint();
  try {
    await Promise.all(fichiers.map(async (f) => {
      const b = await src.blob(f);
      if (!b) throw new Error(`fichier introuvable : « ${f} »`);
      urls[f] = URL.createObjectURL(b);
    }));
    let r: RenduWeb | null = null;
    // Rendu arrêté (scène en erreur) : on n'attend pas plus de 5 s que le moteur rende la main (vu le 8/12 : un rendu
    // arrêté qui ne se terminait jamais, sous charge).
    const abandon = new Promise<never>((_, rejeter) => arret.signal.addEventListener("abort", () => setTimeout(() => rejeter(new Error("rendu arrêté")), 5000)));
    abandon.catch(() => {});
    try {
      r = await Promise.race([abandon, rendreFilmWeb({
        film, pistesBruitages: pistes, bruitage: o.bruitage, conteneur: o.conteneur, captureHtml: o.captureHtml, transparent: o.transparent, durcir: o.durcir, echelle: echelleWeb(o.qualite ?? "1080p"), signal: arret.signal,
        ...(o.lint ? { lint: { filigrane: o.lint.filigrane } } : {}),
        resoudre: (c) => { const u = urls[c]; if (!u) throw new Error(`fichier non chargé : « ${c} »`); return u; },
        onProgress: o.onProgress, onEtape: o.onEtape,
      })]);
    } catch (e) {
      if (!surveillance.erreurs.length) throw e;
    }
    if (surveillance.erreurs.length) throw new Error(`scène libre arrêtée par le bac à sable : ${surveillance.erreurs.join(" ; ")}`);
    return { ...r!, film, ajustements, lint: sonde.mesures(), lintIgnorees: sonde.ignorees() };
  } finally {
    sonde.arreter();
    surveillance.arreter();
    for (const u of Object.values(urls)) URL.revokeObjectURL(u);
  }
}

/**
 * Images fixes d'un film d'aperçu (scène libre, lot W7) : PNG des images demandées, et erreurs de la scène (exception,
 * code refusé, bac à sable). Une scène en erreur rend ses raisons, pas d'images : la boucle les renvoie au modèle.
 */
export async function imagesDepuisSource(src: SourceFilm, images: number[]): Promise<{ images: Blob[]; erreurs: string[]; lint: LigneLint[] }> {
  const { film, fichiers } = await preparerRenduWeb(src, null);
  const urls: Record<string, string> = {};
  const arret = new AbortController();
  const surveillance = surveillerScenes(() => setTimeout(() => arret.abort(), 2000));
  const sonde = releverLint();
  try {
    await Promise.all(fichiers.map(async (f) => {
      const b = await src.blob(f);
      if (!b) throw new Error(`fichier introuvable : « ${f} »`);
      urls[f] = URL.createObjectURL(b);
    }));
    const abandon = new Promise<never>((_, rejeter) => arret.signal.addEventListener("abort", () => setTimeout(() => rejeter(new Error("aperçu arrêté")), 5000)));
    abandon.catch(() => {});
    try {
      const r = await Promise.race([abandon, imagesFixesWeb({ film, images, signal: arret.signal, resoudre: (c) => { const u = urls[c]; if (!u) throw new Error(`fichier non chargé : « ${c} »`); return u; } })]);
      if (!surveillance.erreurs.length) return { images: r, erreurs: [], lint: sonde.mesures() };
    } catch (e) {
      if (!surveillance.erreurs.length) return { images: [], erreurs: [String((e as Error)?.message ?? e).slice(0, 1000)], lint: [] };
    }
    return { images: [], erreurs: [...surveillance.erreurs], lint: [] };
  } finally {
    sonde.arreter();
    surveillance.arreter();
    for (const u of Object.values(urls)) URL.revokeObjectURL(u);
  }
}

/**
 * Contrôle de mise en page d'un film (finitions web) : images de contrôle de chaque scène mesurées par la sonde. Rend
 * les mesures et les erreurs des scènes (une scène en erreur n'est pas mesurée : la raison revient).
 */
export async function controleDepuisSource(src: SourceFilm, o: { filigrane: boolean; onProgress?: (p: number) => void }): Promise<{ mesures: LigneLint[]; erreurs: string[]; ignorees: number }> {
  const { film, fichiers } = await preparerRenduWeb(src, null);
  const urls: Record<string, string> = {};
  const arret = new AbortController();
  const surveillance = surveillerScenes(() => setTimeout(() => arret.abort(), 2000));
  const sonde = releverLint();
  try {
    await Promise.all(fichiers.map(async (f) => {
      const b = await src.blob(f);
      if (!b) throw new Error(`fichier introuvable : « ${f} »`);
      urls[f] = URL.createObjectURL(b);
    }));
    const abandon = new Promise<never>((_, rejeter) => arret.signal.addEventListener("abort", () => setTimeout(() => rejeter(new Error("contrôle arrêté")), 5000)));
    abandon.catch(() => {});
    try {
      await Promise.race([abandon, controleWeb({ film, filigrane: o.filigrane, onProgress: o.onProgress, signal: arret.signal, resoudre: (c) => { const u = urls[c]; if (!u) throw new Error(`fichier non chargé : « ${c} »`); return u; } })]);
      if (!surveillance.erreurs.length) return { mesures: sonde.mesures(), erreurs: [], ignorees: sonde.ignorees() };
    } catch (e) {
      if (!surveillance.erreurs.length) return { mesures: sonde.mesures(), erreurs: [String((e as Error)?.message ?? e).slice(0, 1000)], ignorees: sonde.ignorees() };
    }
    return { mesures: [], erreurs: [...surveillance.erreurs], ignorees: sonde.ignorees() };
  } finally {
    sonde.arreter();
    surveillance.arreter();
    for (const u of Object.values(urls)) URL.revokeObjectURL(u);
  }
}

// Source HTTP : le dossier du film servi sous `base` (404 = absent).
export function sourceHttp(base: string): SourceFilm {
  const lire = async (c: string) => { const r = await fetchNatif(`${base}/${c.split("/").map(encodeURIComponent).join("/")}`); return r.ok ? r : null; };
  return { texte: async (c) => (await lire(c))?.text() ?? null, blob: async (c) => (await lire(c))?.blob() ?? null };
}

export type DemandeRendu = { film: string; bruitages: string; sortie: string; qualite?: QualiteWeb; conteneur?: "mp4" | "webm"; captureHtml?: boolean; transparent?: boolean; durcir?: boolean; progression?: string };

// Envois au serveur local du CLI (quatrième retour du checker) : `fetch` d'origine pris au chargement du module (une
// scène qui remplacerait le global ne voit pas passer les envois) et jeton d'envoi gardé dans ce module, jamais dans un
// global, l'adresse ou le DOM. `armerEnvoi` le reçoit une fois, au chargement de la page, avant toute scène.
const fetchNatif = typeof fetch === "function" ? fetch.bind(globalThis) : (null as unknown as typeof fetch);
let jetonEnvoi = "";
export async function armerEnvoi(origine: string): Promise<void> {
  const r = await fetchNatif(`${origine}/jeton-envoi`);
  if (!r.ok) throw new Error("jeton d'envoi refusé par le serveur local");
  jetonEnvoi = await r.text();
}
const avecJeton = (u: string) => `${u}${u.includes("?") ? "&" : "?"}jeton=${encodeURIComponent(jetonEnvoi)}`;
export const envoyer = (u: string, corps?: BodyInit) => fetchNatif(avecJeton(u), { method: "POST", body: corps });

/**
 * Image de référence du filigrane (retour du checker) : dessinée par une page de rendu NEUVE qui ne charge aucune
 * scène (`?reference=…`), jamais par la page qui rend le film ; le CLI la compare ensuite au MP4 (ffmpeg, côté Bun).
 */
export async function imageDeReference(base: string, qualite: QualiteWeb): Promise<Blob> {
  const brut = await (await fetch(`${base}/storyboard.json`)).json();
  const { film } = preparerFilm(brut);
  const { largeur, hauteur } = dimensions(film.format);
  const e = echelleWeb(qualite);
  const d = await dessinerFiligrane({ largeur: Math.round(largeur * e), hauteur: Math.round(hauteur * e), base: { largeur, hauteur }, da: film.da });
  const png = await pngFiligrane(d);
  if (!png) throw new Error("image du filigrane non produite");
  return png;
}
export type BilanPage = {
  ok: boolean; erreur?: string; images?: number; octets?: number; son?: RenduWeb["son"]; couleur?: RenduWeb["couleur"];
  secondes?: { rendu: number; son: number; total: number }; ajustements?: string[]; agent: string;
  lint?: LigneLint[]; // mesures de la sonde de mise en page pendant le rendu (finitions web)
  lintIgnorees?: number; // lignes « MS_LINT: » non signées écrites dans la console (une scène qui forge), ignorées
};

// Page pilotée (CLI, MCP, test) : rend, puis envoie le fichier en POST à `sortie`. La progression part aussi au
// serveur, par paliers de 5 %, quand `progression` est donné.
export async function rendrePourLeServeur(d: DemandeRendu): Promise<BilanPage> {
  const t0 = performance.now();
  try {
    const catalogue = await fetch(`${d.bruitages}/bruitages.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let palier = -1;
    const r = await rendreDepuisSource(sourceHttp(d.film), {
      qualite: d.qualite, conteneur: d.conteneur, captureHtml: d.captureHtml, transparent: d.transparent, durcir: d.durcir, catalogue, bruitage: (f) => `${d.bruitages}/${encodeURIComponent(f)}`,
      // Sonde de mise en page pendant le rendu, comme le moteur serveur : avertissement dans rendu.json.
      lint: { filigrane: d.durcir === true },
      onProgress: d.progression ? (p) => { const k = Math.floor(p * 20); if (k > palier) { palier = k; envoyer(`${d.progression}?p=${k * 5}`).catch(() => {}); } } : undefined,
    });
    const envoi = await envoyer(d.sortie, r.blob);
    if (!envoi.ok) throw new Error(`envoi du film refusé (${envoi.status})`);
    return { ok: true, images: dureeFilmImages(r.film), octets: r.blob.size, son: r.son, couleur: r.couleur, ajustements: r.ajustements, lint: r.lint, lintIgnorees: r.lintIgnorees,
      secondes: { ...r.secondes, total: (performance.now() - t0) / 1000 }, agent: navigator.userAgent };
  } catch (e) {
    return { ok: false, erreur: String((e as Error)?.message ?? e).slice(0, 2000), agent: navigator.userAgent };
  }
}
