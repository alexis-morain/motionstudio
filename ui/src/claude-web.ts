// Claude dans le studio web (lot W7), fait dans la page : storyboard (charte du sujet d'abord pour un film sans site),
// scène libre (aperçu dans le cadre de rendu isolé, relecture), retouche, doublage. Un seul mode : la clé Anthropic du
// visiteur, gardée chiffrée dans ce navigateur (src/web/cle-anthropic.ts), appel direct d'Anthropic depuis la page
// (src/claude/cle-commun.ts) ; prompts construits ici (src/prompts). Aucun compte, aucun service nécessaire.
// Le travail se lance, puis tourne dans l'onglet : marque et journal dans le projet (le studio les lit), fin annoncée
// par l'événement `ms-claude`. Les scènes libres ne s'exécutent jamais dans la page : seulement dans le cadre isolé,
// d'une autre origine, qui n'atteint ni la clé (IndexedDB du studio) ni la session.
import { creerClaudeCle, URL_ANTHROPIC_PERMISE } from "../../src/claude/cle-commun";
import { URL_MESSAGES } from "../../src/claude/messages";
import { avecPlafond, lirePlafondTexte } from "../../src/claude/plafond";
import { ErreurClaude, type Claude } from "../../src/claude/types";
import { fichiersDuFilm, preparerFilm } from "../../src/film/preparation";
import { FPS, type Film, type Format } from "../../src/film/schema";
import { filmDApercu, imagesDeLaScene, PARTS_APERCU } from "../../src/libre/apercu-commun";
import { lireCoutsProjet, noterCoutProjet } from "../../src/stockage/couts";
import { stockageOpfs } from "../../src/stockage/opfs";
import { lireTexte, type Stockage } from "../../src/stockage/stockage";
import { baseIndexedDb, coffreFournisseur, type CoffreFournisseur } from "../../src/web/cle-anthropic";
import { claudeFournisseur } from "../../src/claude/fournisseur-commun";
import { fournisseurDe } from "../../src/claude/fournisseurs";
import { CLE_REGLAGE, lireReglageWeb, origineDe, urlDe, type ReglageWeb } from "../../src/web/fournisseurs-web";
import { avecTravail, doublerProjet, imagesDuProjet, libreProjet, retoucheProjet, storyboardProjet, type ApercuWeb, type ContexteClaude } from "../../src/web/claude-projet";
import { etudeDuService } from "../../src/web/etude-web";
import { lireJson } from "../../src/stockage/stockage";
import { tirerJeton } from "../../src/web/protocole-rendu";
import { langue } from "./i18n";
import { controleDansLeCadre, travailDansLeCadre } from "./rendu-web";
import { defautsDApercu } from "../../src/film/lint-commun";
import { policeGoogleWeb } from "../../src/web/police-web";
import { lireReglageSauvegarde, programmerSauvegarde } from "./web";

// Un coffre par fournisseur et par onglet (la clé « pour cette session seulement » vit dans la mémoire du coffre).
// Celui d'Anthropic garde ses entrées d'avant : une clé déjà enregistrée reste lisible.
const base = baseIndexedDb();
const coffres = new Map<string, CoffreFournisseur>();
export const coffreDe = (id: string): CoffreFournisseur => { if (!coffres.has(id)) coffres.set(id, coffreFournisseur(base, id)); return coffres.get(id)!; };
export const coffre = coffreDe("anthropic");

/** Fournisseur choisi dans les réglages (gardé dans ce navigateur, rien de secret) ; Anthropic par défaut. */
export const reglageFournisseur = (): ReglageWeb => { try { return lireReglageWeb(JSON.parse(localStorage.getItem(CLE_REGLAGE) ?? "null")); } catch { return { id: "anthropic" }; } };
// Le réglage de chaque fournisseur est aussi gardé à part : revenir à un fournisseur retrouve son adresse et ses modèles.
const CLE_MEMOIRE = "ms-fournisseurs-memoire";
export const poserReglageFournisseur = (r: ReglageWeb) => {
  const v = lireReglageWeb(r);
  localStorage.setItem(CLE_REGLAGE, JSON.stringify(v));
  try { localStorage.setItem(CLE_MEMOIRE, JSON.stringify({ ...JSON.parse(localStorage.getItem(CLE_MEMOIRE) ?? "{}"), [v.id]: v })); } catch { /* réglage non gardé : sans conséquence */ }
};
/** Réglage à reprendre en choisissant un fournisseur : celui qu'on y avait fait, sinon rien. */
export const reglageDuFournisseur = (id: string): ReglageWeb => { try { return lireReglageWeb({ ...JSON.parse(localStorage.getItem(CLE_MEMOIRE) ?? "{}")[id], id }); } catch { return lireReglageWeb({ id }); } };

// Adresse d'Anthropic : la vraie. Studio construit pour les essais seulement (MS_ESSAIS=1, jamais la version
// publique) : un faux Anthropic sur la boucle locale (`ms-anthropic-url`).
const ESSAIS = typeof __MS_ESSAIS__ !== "undefined" && __MS_ESSAIS__;
function adresseAnthropic(): string {
  if (!ESSAIS) return URL_MESSAGES;
  const u = localStorage.getItem("ms-anthropic-url");
  return u && URL_ANTHROPIC_PERMISE(u, true) ? u : URL_MESSAGES;
}

/** Branche Claude du studio web pour un projet, selon le mode ; langue de l'interface ajoutée aux données. */
export async function claudeDuStudio(s: Stockage, nom: string, journal: (m: string) => void = () => {}): Promise<Claude> {
  const images = imagesDuProjet(s, () => nom);
  const r = reglageFournisseur();
  const f = fournisseurDe(r.id)!;
  let claude: Claude;
  if (r.id === "anthropic" && !r.standard && !r.fort) {
    // Anthropic sans modèle choisi : la branche d'avant, inchangée.
    if ((await coffre.etat()) === "aucune") throw new ErreurClaude("aucune clé API Anthropic : la saisir dans les réglages", { definitive: true, code: "cle-absente" });
    claude = creerClaudeCle({ cle: () => coffre.lire(), navigateur: true, images, url: adresseAnthropic(), boucle: ESSAIS });
  } else {
    const c = coffreDe(r.id);
    if (!f.local && (await c.etat()) === "aucune") throw new ErreurClaude(`aucune clé ${f.nom} : la saisir dans les réglages`, { definitive: true, code: "cle-absente" });
    // La clé ne part qu'à l'origine pour laquelle elle a été saisie (le coffre rend null pour une autre).
    claude = claudeFournisseur({ id: r.id, url: f.local ? urlDe(f, r) : undefined, standard: r.standard, fort: r.fort }, { cle: () => c.lire(origineDe(f, r)), navigateur: true, images });
  }
  claude = avecPlafond(claude, {
    film: nom, journal,
    lire: async () => ({ plafond: lirePlafondTexte(await lireTexte(s, nom, "projet.json")), couts: await lireCoutsProjet(s, nom) }),
    noter: (l) => noterCoutProjet(s, nom, l),
  });
  const l = langue();
  return { ...claude, appeler: (route, donnees, o) => claude.appeler(route, { ...donnees, langueInterface: l } as typeof donnees, o) };
}

/**
 * Aperçu d'une scène libre dans le cadre de rendu isolé : le film d'aperçu (la scène seule, sans son) et ses médias
 * partent en données, les PNG reviennent. Format du film : 20, 60 et 95 % ; autres formats demandés : la fin.
 */
export const apercuLibreWeb: ApercuWeb = async (nom, f, index, formats) => {
  const s = stockageOpfs();
  const images: { format: Format; part: number; png: Blob }[] = [];
  const defauts: string[] = [];
  const erreursSonde: string[] = [];
  for (const [k, format] of formats.entries()) {
    const brut = filmDApercu({ ...f, format, musique: null, bruitages: false }, index);
    const film = { ...brut, scenes: brut.scenes.map((x) => (x.voix ? { ...x, voix: { texte: x.voix.texte } } : x)) } as Film;
    const parts = k === 0 ? PARTS_APERCU : [0.95];
    const cadres = imagesDeLaScene(Math.round(film.scenes[0].duree * FPS), parts, film.scenes.length > 1);
    const fichiers: Record<string, ArrayBuffer> = {};
    for (const c of fichiersDuFilm(preparerFilm(film).film)) {
      const b = await s.lire(nom, c);
      if (!b) throw new Error(`fichier introuvable : « ${c} »`);
      fichiers[c] = await b.arrayBuffer();
    }
    const jeton = tirerJeton();
    const r = await travailDansLeCadre({ ms: "images", demande: { jeton, textes: { "storyboard.json": JSON.stringify(film) }, fichiers, images: cadres } },
      Object.values(fichiers), film.scenes[0].duree, () => {}, (m) => (m.ms === "images" && m.jeton === jeton ? m : undefined));
    if (r.erreurs.length) return { images: [], erreurs: r.erreurs };
    if (r.images.length !== cadres.length) return { images: [], erreurs: ["aperçu incomplet"] };
    r.images.forEach((png, i) => images.push({ format, part: parts[i], png: new Blob([png], { type: "image/png" }) }));
    // Mise en page mesurée par la sonde sur ces mêmes images (finitions web), comme l'aperçu du Mac.
    const lint = defautsDApercu(r.lint, cadres, parts, format);
    defauts.push(...lint.defauts);
    erreursSonde.push(...lint.erreurs);
  }
  return { images, erreurs: erreursSonde, defauts: [...new Set(defauts)] };
};

export type FinClaude = { nom: string; type: string; ok: boolean; texte: string };
const annoncer = (d: FinClaude) => dispatchEvent(new CustomEvent("ms-claude", { detail: d }));

/**
 * Lance un travail Claude sur un projet et rend la main dès que la marque « en cours » est posée (le studio suit le
 * journal). La branche est vérifiée avant (pas de session, pas de clé : erreur tout de suite). Fin : sauvegarde du
 * projet et événement `ms-claude`.
 */
async function lancer(nom: string, type: string, f: (c: ContexteClaude) => Promise<string | void>, autres: string[] = []) {
  const s = stockageOpfs();
  let journalDuTravail: ContexteClaude["journal"];
  const claude = await claudeDuStudio(s, nom, (m) => journalDuTravail?.(m));
  let demarre!: () => void;
  const pret = new Promise<void>((ok) => { demarre = ok; });
  const travail = avecTravail(s, nom, type, (journal) => { demarre(); journalDuTravail = journal; return f({ s, nom, claude, journal, apercu: apercuLibreWeb, controle: (n, film) => controleDansLeCadre(n, film),
    // Police de la charte du sujet : Google Fonts lu par la page, Figtree du studio en repli.
    police: (famille) => policeGoogleWeb(s, nom, famille, { repli: policeStudio }) }); });
  await Promise.race([pret, travail]);
  travail.then((texte) => annoncer({ nom, type, ok: true, texte: texte ?? "" }), (e) => annoncer({ nom, type, ok: false, texte: String((e as Error)?.message ?? e) }))
    .finally(() => { for (const n of [nom, ...autres]) programmerSauvegarde(n, 0); });
}

// Film depuis un site (lot W5) : l'étude passe par un service (Browser Run) que l'utilisateur héberge lui-même, sinon l'app de bureau.
export { SANS_SERVICE_ETUDE } from "../../src/libre";
import { SANS_SERVICE_ETUDE } from "../../src/libre";

/** Avant de créer un film depuis un site : session du service (étude) et Claude prêt (storyboard), sinon erreur claire. */
export async function verifierAvantEtude(): Promise<void> {
  if (!lireReglageSauvegarde()) throw new Error(SANS_SERVICE_ETUDE);
  await claudeDuStudio(stockageOpfs(), "verification");
}

const policeStudio = () => fetch("/polices/figtree-variable.woff2").then((r) => { if (!r.ok) throw new Error("police du studio introuvable"); return r.blob(); });

/** Étude du site par le service, fichiers copiés dans le projet (OPFS), puis storyboard ; suivi par le journal du projet. */
export async function etudeWeb(nom: string, url: string, brief: string) {
  const r = lireReglageSauvegarde();
  if (!r) throw new Error(SANS_SERVICE_ETUDE);
  return lancer(nom, "étude", async (c) => {
    await etudeDuService({ s: c.s, nom, service: r.service, session: r.session, journal: c.journal ?? (() => {}), police: policeStudio }, url);
    await storyboardProjet(c, brief);
  });
}

/** Visite du site filmée par le service (Browser Run), assemblée en MP4 dans la page ; sans Claude. */
export async function visiteWeb(nom: string, secondes: number) {
  const r = lireReglageSauvegarde();
  if (!r) throw new Error(SANS_SERVICE_ETUDE);
  const s = stockageOpfs();
  const url = (await lireJson<{ url?: string }>(s, nom, "etude.json"))?.url;
  if (!url) throw new Error("pas d'URL étudiée pour ce film");
  const { visiteDuService } = await import("../../src/web/visite-web");
  let demarre!: () => void;
  const pret = new Promise<void>((ok) => { demarre = ok; });
  const travail = avecTravail(s, nom, "visite du site", (journal) => { demarre(); return visiteDuService({ s, nom, service: r.service, session: r.session, journal }, url, secondes); });
  await Promise.race([pret, travail]);
  travail.then((texte) => annoncer({ nom, type: "visite du site", ok: true, texte }), (e) => annoncer({ nom, type: "visite du site", ok: false, texte: String((e as Error)?.message ?? e) }))
    .finally(() => programmerSauvegarde(nom, 0));
}

/**
 * Film de référence (lot W8) : le service télécharge le lien (yt-dlp dans un conteneur, 24 h en R2) et la page le copie dans
 * le projet ; ou un fichier importé (repli). Puis coupes et images clés (la page), fiche de style (Claude) ; suivi par le journal.
 */
export async function referenceWeb(nom: string, source: string | File) {
  const { SANS_SERVICE_REFERENCE, analyserReferenceWeb, poserFichierReference, telechargerReference } = await import("../../src/web/reference-web");
  const r = lireReglageSauvegarde();
  if (typeof source === "string" && !r) throw new Error(SANS_SERVICE_REFERENCE);
  const { detecterPlansWeb } = await import("../../src/web/plans-web");
  return lancer(nom, "référence", async (c) => {
    const journal = c.journal ?? (() => {});
    const video = typeof source === "string"
      ? await telechargerReference({ s: c.s, nom, service: r!.service, session: r!.session, journal }, source)
      : await poserFichierReference({ s: c.s, nom, journal }, source);
    await analyserReferenceWeb(c, video, {
      detecter: (v) => detecterPlansWeb(v),
      convertir: async (f) => (await (await import("../../src/web/convertir-video")).convertirPourScene(f)).mp4,
    });
  });
}

export const storyboardWeb = (nom: string, brief: string) => lancer(nom, "storyboard", async (c) => { await storyboardProjet(c, brief); });

export async function libreWeb(nom: string, position: number, intention: string) {
  return lancer(nom, "scène libre", async (c) => {
    // L'intention vient de l'inspecteur (storyboard enregistré) ; elle est reprise telle quelle.
    const t = await lireTexte(c.s, nom, "storyboard.json");
    const f = JSON.parse(t ?? "{}") as Film;
    const sc = f.scenes?.[position - 1];
    if (sc?.type === "libre" && intention.trim() && sc.intention !== intention.trim()) {
      await c.s.ecrire(nom, "storyboard.json", JSON.stringify({ ...f, scenes: f.scenes.map((x, i) => (i === position - 1 ? { ...sc, intention: intention.trim() } : x)) }, null, 2));
    }
    await libreProjet(c, position - 1);
  });
}

export const demandeWeb = (nom: string, position: number, texte: string) => lancer(nom, "modification", async (c) => { await retoucheProjet(c, position - 1, texte); });

export async function doublerWeb(nom: string, code: string) {
  const copie = `${nom}-${code}`.slice(0, 80);
  await lancer(nom, "doublage", async (c) => doublerProjet(c, code), [copie]);
  return { nom: copie };
}
