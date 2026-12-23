// Claude dans le studio web (lot W7) : les travaux qui appellent Claude, écrits contre l'interface de stockage (OPFS
// dans la page, mémoire dans les tests) et une branche Claude donnée (Worker en crédits, ou clé du client). Mêmes
// contrôles que le moteur du Mac (src/storyboard/assembler.ts, src/libre/boucle.ts, src/langue/traduire.ts), contrôle
// de mise en page compris (fait par la page dans le cadre de rendu isolé, `controle`), police Google de la charte du
// sujet (chargée par la page, `police`) ; ce que le web n'a pas encore :
// bibliothèque, kits de marque. Coûts dans couts.json du projet. Pur : navigateur et Bun.
import { appelA, quiRepond } from "../claude/designation";
import type { Claude, Niveau, ReponseClaude } from "../claude/types";
import { estDefinitive } from "../claude/types";
import type { DonneesRoutes, Route } from "../prompts";
import { etudePourPrompt } from "../prompts/storyboard";
import { lireDuree } from "../modeles";
import { preparerFilm } from "../film/preparation";
import { dureeFilmImages, FPS, type Film, type Format, type Scene } from "../film/schema";
import type { Etude } from "../etude/etudier";
import { validerCharte } from "../etude/charte-validation";
import { extraireJson, raisonRefus, sourcesStoryboard, verifierStoryboard, type Reglages } from "../storyboard/assembler";
import { lireBriefGuide } from "../storyboard/brief";
import { chiffresNonSources, citationsNonSources, motsBannis } from "../storyboard/controles";
import { boucleSceneLibre, retourRelecture, type ImageVue, type Outils, type ResultatLibre } from "../libre/boucle";
import { oublierAppels } from "../claude/plafond";
import { traduireAvec } from "../langue/traduire";
import { langueDepuis, LANGUES, type Langue } from "../langue/langue";
import { couperPhrase } from "../progres";
import { noterCoutProjet } from "../stockage/couts";
import { copierProjet, lireJson, lireTexte, type Stockage } from "../stockage/stockage";
import type { ImageJointe } from "../claude/messages";
import { ecrireJson, ecrireStoryboard, type Journal } from "./projet-web";
import { extraireFiche, ficheEnMarkdown, type Fiche } from "../reference/fiche";
import type { PlanImage } from "../reference/plans";
import { messagesLint, type LintScene } from "../film/lint-commun";
import { ecrireLintProjet } from "../stockage/lint-projet";
export * from "./projet-web";

// Aperçu d'une scène libre (fait par la page, dans le cadre de rendu isolé) : images PNG à 20, 60 et 95 % et erreurs
// de la scène. Les images sont rangées dans le projet par l'appelant de la boucle.
// `defauts` : défauts de mise en page relevés par la sonde sur ces images (bloquants, comme l'aperçu du Mac).
export type ApercuWeb = (nom: string, f: Film, index: number, formats: Format[]) => Promise<{ images: { format: Format; part: number; png: Blob }[]; erreurs: string[]; defauts?: string[] }>;
// Contrôle de mise en page d'un film (finitions web) : fait par la page dans le cadre de rendu isolé ; null quand le
// contrôle n'a pas pu se faire (il ne bloque pas alors, comme au Mac).
export type ControleWeb = (nom: string, f: Film) => Promise<LintScene[] | null>;

// Police proposée par la charte du sujet, chargée par la page (Google Fonts, src/web/police-web.ts) ; sans elle, Figtree.
export type PoliceWeb = (famille: string) => Promise<{ police: Etude["police"]; source: Etude["policeSource"] }>;

export type ContexteClaude = { s: Stockage; nom: string; claude: Claude; journal?: Journal; apercu?: ApercuWeb; controle?: ControleWeb; police?: PoliceWeb };

// Contrôle du film : défauts en clair, une phrase chacun ; un contrôle impossible est signalé au journal, sans bloquer.
async function controler(c: ContexteClaude, f: Film): Promise<{ lint: LintScene[] | null; defauts: string[] }> {
  if (!c.controle) return { lint: null, defauts: [] };
  try {
    const lint = await c.controle(c.nom, f);
    if (!lint) c.journal?.("  contrôle de mise en page impossible : le film n'a pas été mesuré");
    for (const s of lint ?? []) if (s.erreur) c.journal?.(`  contrôle de mise en page, scène ${s.scene} : ${couperPhrase(s.erreur, 200)}`);
    return { lint, defauts: lint ? messagesLint(lint) : [] };
  } catch (e) {
    c.journal?.(`  contrôle de mise en page impossible : ${couperPhrase(String((e as Error)?.message ?? e), 200)}`);
    return { lint: null, defauts: [] };
  }
}


// Appel d'une route, coût noté dans couts.json du projet.
async function appeler<R extends Route>(c: ContexteClaude, route: R, donnees: DonneesRoutes[R], quoi: string, modele?: Niveau): Promise<ReponseClaude> {
  const r = await c.claude.appeler(route, donnees, modele ? { modele } : {});
  await noterCoutProjet(c.s, c.nom, { quoi, poste: "claude", route, fournisseur: r.fournisseur, modele: r.modele, jetons: r.jetons, cout: r.cout, ...(r.coutConnu === false ? { coutConnu: false } : {}), ...(r.appelPaye ? { appelPaye: r.appelPaye } : {}), devise: "USD" });
  return r;
}

// ─── Images jointes (relecture) : lues dans le projet ───────────────────────

const TYPES: Record<string, ImageJointe["type"]> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
export async function enBase64(b: Blob): Promise<string> {
  const o = new Uint8Array(await b.arrayBuffer());
  let t = "";
  for (let i = 0; i < o.length; i += 0x8000) t += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(t);
}
/** Images d'une route lues dans le projet (les chemins des données sont relatifs au projet). */
export function imagesDuProjet(s: Stockage, nom: () => string) {
  return async <R extends Route>(route: R, donnees: DonneesRoutes[R]): Promise<ImageJointe[]> => {
    const chemins = route === "relecture" ? (donnees as DonneesRoutes["relecture"]).images.map((i) => i.chemin)
      : route === "fiche" ? (donnees as DonneesRoutes["fiche"]).plans.map((p) => p.image) : [];
    return Promise.all(chemins.map(async (c) => {
      const type = TYPES[c.split(".").pop()!.toLowerCase()];
      const b = await s.lire(nom(), c);
      if (!type || !b) throw new Error(`image introuvable dans le projet : « ${c} »`);
      return { type, base64: await enBase64(b) };
    }));
  };
}

// ─── Film de référence (lot W8) ──────────────────────────────────────────

/**
 * Fiche de style d'un film de référence déjà détaillé en plans (images clés dans le projet, `reference/images/plan-N.jpg`) :
 * Claude la rédige, reference/fiche.json (pour le storyboard) et reference/reference.md (pour le client) sont écrits.
 * Comme `analyserReference` au Mac (src/reference/analyser.ts). Une réponse sans fiche JSON est redemandée une fois.
 */
export async function ficheProjet(c: ContexteClaude, plans: PlanImage[]): Promise<Fiche> {
  let derniere = "";
  for (let essai = 1; essai <= 2; essai++) {
    c.journal?.(`fiche de la référence : ${plans.length} plans, appel ${appelA(await quiRepond(c.claude, "fiche"))}${essai > 1 ? " (2e essai)" : ""}…`);
    try {
      const r = await appeler(c, "fiche", { plans }, "fiche du film de référence");
      const fiche = extraireFiche(r.texte);
      await ecrireJson(c.s, c.nom, "reference/fiche.json", fiche);
      await c.s.ecrire(c.nom, "reference/reference.md", ficheEnMarkdown(fiche));
      return fiche;
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = raisonRefus(e);
      c.journal?.(`  fiche, essai ${essai} refusé : ${couperPhrase(derniere, 200)}`);
    }
  }
  throw new Error(`la fiche de la référence n'a pas pu être écrite (${couperPhrase(derniere, 200)})`);
}

// ─── Charte d'après le sujet ───────────────────────────────────────────────

/** Charte proposée par Claude pour un projet sans site, validée, posée dans etude.json (une fois par projet). */
export async function charteProjet(c: ContexteClaude): Promise<Etude> {
  const etude = (await lireJson<Etude>(c.s, c.nom, "etude.json"))!;
  let derniere = "";
  for (let essai = 1; essai <= 3; essai++) {
    c.journal?.(`charte du sujet : essai ${essai}/3, appel ${appelA(await quiRepond(c.claude, "charte"))}…`);
    try {
      const r = await appeler(c, "charte", { titre: etude.titre, brief: etude.texteSource, ...(derniere ? { refus: derniere } : {}) }, `charte du sujet (essai ${essai})`);
      const { charte, erreurs } = validerCharte(extraireJson(r.texte));
      if (charte && !erreurs.length) {
        const { police: famille, ton, fond, texte, accent, ...enrichie } = charte;
        // Police proposée chargée par la page (Google Fonts, Figtree en repli), comme charteDuSujet au Mac.
        const chargee = c.police ? await c.police(famille).catch(() => null) : null;
        const police = chargee ? { police: chargee.police, policeSource: chargee.source } : {};
        const pret: Etude = { ...etude, palette: { fond, texte, accent }, charte: enrichie, ...police, ton, charteSujet: true };
        await ecrireJson(c.s, c.nom, "etude.json", pret);
        c.journal?.(`charte du sujet : ${fond} / ${texte} / ${accent}, police ${pret.police?.famille ?? "Figtree"} (${pret.policeSource ?? "repli"}), ton : ${ton}`);
        return pret;
      }
      derniere = erreurs.join(" ; ");
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = raisonRefus(e);
    }
    c.journal?.(`  charte, essai ${essai} refusé : ${couperPhrase(derniere, 200)}`);
  }
  c.journal?.(`  charte du sujet impossible : charte par défaut gardée`);
  return etude;
}

// ─── Scène libre ───────────────────────────────────────────────────────────

/** Outils de la boucle des scènes libres dans le studio web : Claude du projet, aperçu de la page, relecture. */
export function outilsWeb(c: ContexteClaude): Outils {
  if (!c.apercu) throw new Error("aperçu des scènes libres indisponible");
  const apercu = c.apercu;
  return {
    appel: async (_p, modele, donnees) => c.claude.appeler("libre", donnees, { modele }),
    apercu: async (_d, f, index, essai, formats) => {
      const a = await apercu(c.nom, f, index, formats);
      const images: ImageVue[] = [];
      for (const im of a.images) {
        const chemin = `libres/.essais/${String(index + 1).padStart(2, "0")}-e${essai}-${im.format.replace(":", "x")}-${Math.round(im.part * 100)}.png`;
        await c.s.ecrire(c.nom, chemin, im.png);
        images.push({ format: im.format, part: im.part, chemin });
      }
      // Défauts de mise en page mesurés par la sonde sur ces images (finitions web), bloquants comme au Mac.
      return { images, defauts: a.defauts ?? [], erreurs: a.erreurs };
    },
    relecture: async (images, intention, modele) => {
      const r = await c.claude.appeler("relecture", { images, intention }, { modele });
      return retourRelecture(r);
    },
    relectureSautee: async () => {
      const k = await c.claude.capacites?.("relecture");
      return k?.statut === "sauter" ? k.modele : null;
    },
    qui: (modele) => quiRepond(c.claude, "libre", modele),
    avertissement: async () => { const k = await c.claude.capacites?.("libre"); return k?.statut === "ok" ? k.avertissement ?? null : null; },
  };
}

async function lireFilm(s: Stockage, nom: string): Promise<Film> {
  const t = await lireTexte(s, nom, "storyboard.json");
  if (t === null) throw new Error("ce film n'a pas encore de storyboard");
  return preparerFilm(JSON.parse(t)).film;
}

async function contexteLibre(s: Stockage, nom: string) {
  const etude = await lireJson<Etude>(s, nom, "etude.json") ?? ({} as Etude);
  const projet = await lireJson<{ brief?: string }>(s, nom, "projet.json") ?? {};
  return { etude, brief: String(projet.brief ?? "") };
}

/** Écrit (ou réécrit) une scène libre d'un film en mémoire ; rend le résultat de la boucle. Ne touche pas au storyboard. */
export async function ecrireLibreWeb(c: ContexteClaude, f: Film, index: number, o: { modification?: { demande: string; code: string }; formats?: Format[] } = {}): Promise<ResultatLibre> {
  return boucleSceneLibre(f, index, {
    outils: outilsWeb(c), dossier: c.nom, contexte: await contexteLibre(c.s, c.nom), formats: o.formats, journal: c.journal, modification: o.modification,
    ecrireCode: (fichier, code) => c.s.ecrire(c.nom, fichier, code),
    noter: (l) => noterCoutProjet(c.s, c.nom, { ...l, poste: "claude", devise: "USD" }),
  });
}

/** Scène libre d'un film enregistré (bouton « Écrire la scène ») : intention lue dans le storyboard, film réécrit. */
export async function libreProjet(c: ContexteClaude, index: number): Promise<ResultatLibre> {
  const f = await lireFilm(c.s, c.nom);
  const r = await ecrireLibreWeb(c, f, index);
  if (r.film !== f) await ecrireStoryboard(c.s, c.nom, r.film);
  if (!r.reussi) throw r.arret ?? new Error(r.erreur ?? `scène libre ${index + 1} impossible`);
  return r;
}

// ─── Storyboard ────────────────────────────────────────────────────────────

/** Storyboard d'un projet du studio web : charte du sujet d'abord pour un projet sans site, 3 essais, scènes libres. */
export async function storyboardProjet(c: ContexteClaude, briefDonne = ""): Promise<Film> {
  const { s, nom } = c;
  const journal = c.journal ?? (() => {});
  let etude = await lireJson<Etude>(s, nom, "etude.json");
  if (!etude) throw new Error("ce projet n'a pas d'étude (etude.json)");
  const projet = await lireJson<Record<string, unknown>>(s, nom, "projet.json") ?? {};
  if (projet.sansSite && !etude.charteSujet) etude = await charteProjet(c);
  const brief = briefDonne || String(projet.brief ?? "");
  if (briefDonne && briefDonne !== projet.brief) await ecrireJson(s, nom, "projet.json", { ...projet, brief: briefDonne });
  const reglages: Reglages = { format: projet.format as Film["format"], maquettes: projet.maquettes as Film["maquettes"], voixOff: (projet.voixOff ?? null) as Film["voixOff"] };
  for (const k of Object.keys(reglages) as (keyof Reglages)[]) if (reglages[k] === undefined) delete reglages[k];
  const opts = { modele: projet.modele as string | undefined, voix: !!projet.voixOff, duree: lireDuree(projet.duree), reglages };
  const guide = lireBriefGuide(projet.briefGuide);
  const ctx = sourcesStoryboard(etude, brief, { sources: "", kit: null }, guide);
  const donnees: DonneesRoutes["storyboard"] = {
    etude: etudePourPrompt(etude), brief,
    options: { modele: opts.modele, voix: opts.voix, duree: opts.duree, langue: projet.langue as string | undefined, voixOff: reglages.voixOff ?? null },
    bibliotheque: [], marque: null, briefGuide: guide, reference: await lireJson(s, nom, "reference/fiche.json"),
  };
  const ecrites = new Map<string, Scene>();
  let derniere = "";
  const qui = await quiRepond(c.claude, "storyboard");
  for (let essai = 1; essai <= 3; essai++) {
    const etape = (quoi: string) => journal(`storyboard : essai ${essai}/3, ${quoi}…`);
    try {
      etape(`appel ${appelA(qui)}`);
      const r = await appeler(c, "storyboard", { ...donnees, ...(derniere ? { refus: derniere } : {}) }, `storyboard (essai ${essai})`);
      const notes: string[] = [];
      let f = verifierStoryboard(etude, r.texte, opts, ctx, notes);
      for (const n of notes) journal(`  ${n}`);
      // Scènes libres, une à la fois ; celles déjà écrites par un essai précédent ne sont pas réécrites.
      for (let i = 0; i < f.scenes.length; i++) {
        const sc = f.scenes[i];
        if (sc.type !== "libre" || sc.fichier) continue;
        const cle = `${f.format}|${sc.intention}`;
        const connue = ecrites.get(cle);
        if (connue?.type === "libre") { f = { ...f, scenes: f.scenes.map((x, k) => (k === i ? { ...sc, fichier: connue.fichier, props: connue.props } : x)) }; continue; }
        if (i === f.scenes.findIndex((x) => x.type === "libre" && !x.fichier)) etape("écriture des scènes libres");
        const l = await ecrireLibreWeb(c, f, i);
        // Arrêt définitif (plafond du film, quota) : le premier storyboard, payé, est gardé avec les scènes déjà écrites ; un
        // storyboard déjà là n'est pas touché.
        if (l.arret && (await lireTexte(s, nom, "storyboard.json")) === null) {
          await ecrireStoryboard(s, nom, f).then(() => journal("  storyboard gardé, scènes libres à écrire"), () => { /* storyboard à revoir : c'est l'arrêt qui compte */ });
        }
        if (!l.reussi && l.film === f) throw l.arret ?? new Error(l.erreur ?? `scène libre ${i + 1} impossible`);
        f = l.film;
        if (l.reussi) ecrites.set(cle, f.scenes[i]);
      }
      // Contrôle de mise en page (décision 3 : bloquant pendant la génération), comme le moteur du Mac.
      let lint: LintScene[] | null = null;
      if (c.controle) {
        etape("contrôle de mise en page");
        const r = await controler(c, preparerFilm(f).film);
        if (r.defauts.length) throw new Error(`mise en page : ${r.defauts.join(" ; ")}`);
        lint = r.lint;
      }
      const film = await ecrireStoryboard(s, nom, f);
      if (lint) await ecrireLintProjet(s, nom, lint);
      journal(`storyboard : ${film.scenes.length} scènes, ${(dureeFilmImages(film) / FPS).toFixed(1)} s (essai ${essai})`);
      return film;
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = raisonRefus(e);
      journal(`  essai ${essai}/3 refusé : ${couperPhrase(derniere, 400)}`);
    }
  }
  throw new Error(`storyboard impossible après 3 essais : ${derniere}`);
}

// ─── Retouche d'une scène, historique ──────────────────────────────────────

const GLOBALES: [RegExp, string][] = [
  [/\b(9:16|16:9|4:5|1:1|format|vertical|carré|paysage)\b/i, "le format se change en haut du studio"],
  [/\bvoix off\b|\bvoix (de|d’|d')?\s?(femme|homme)|\bchange[rz]? la voix\b/i, "la voix se règle dans l’onglet Audio"],
  [/\bdurée du film\b|\bfilm (plus )?(court|long)\b/i, "la durée du film se règle à la création ou dans les durées des scènes"],
  [/\bmusique\b/i, "la musique se choisit dans l’onglet Export"],
];

function garderFichiers(avant: Scene, apres: Record<string, unknown>): Record<string, unknown> {
  const r = { ...apres };
  for (const k of ["capture", "desktop", "mobile", "image", "fichier", "debut"] as const) if (k in avant) r[k] = (avant as Record<string, unknown>)[k];
  if (avant.type === "sections" && Array.isArray(r.cartes)) {
    r.cartes = (r.cartes as { legende?: string }[]).map((x, i) => ({ ...x, image: avant.cartes[Math.min(i, avant.cartes.length - 1)].image }));
  }
  const voix = r.voix as { texte?: string } | undefined;
  if (avant.voix?.texte && voix?.texte === avant.voix.texte) r.voix = avant.voix;
  else if (voix?.texte) r.voix = { texte: voix.texte };
  return r;
}

async function garderVersion(s: Stockage, nom: string, i: number) {
  const n = (await s.lister(nom)).filter((f) => /^historique\/[^/]+\.json$/.test(f.chemin)).length + 1;
  const b = await s.lire(nom, "storyboard.json");
  if (b) await s.ecrire(nom, `historique/${String(n).padStart(4, "0")}-${new Date().toISOString().replace(/[:.]/g, "-")}-scene-${i + 1}.json`, b);
}

/** Retouche d'une scène demandée en langage courant (comme `ms demande`) ; version d'avant gardée dans historique/. */
export async function retoucheProjet(c: ContexteClaude, i: number, demande: string): Promise<{ scene: Scene; essais: number }> {
  const globale = GLOBALES.find(([r]) => r.test(demande))?.[1];
  if (globale) throw new Error(`demande qui touche tout le film : ${globale}`);
  const f = await lireFilm(c.s, c.nom);
  const avant = f.scenes[i];
  if (!avant) throw new Error(`scène ${i + 1} hors du film (1 à ${f.scenes.length})`);
  if (avant.type === "libre" && avant.fichier) {
    const code = await lireTexte(c.s, c.nom, avant.fichier) ?? "";
    const r = await ecrireLibreWeb(c, f, i, { modification: { demande, code } });
    if (!r.reussi) throw r.arret ?? new Error(r.erreur ?? "scène libre : modification impossible");
    await garderVersion(c.s, c.nom, i);
    const g = await ecrireStoryboard(c.s, c.nom, r.film);
    return { scene: g.scenes[i], essais: r.essais };
  }
  const etude = await lireJson<Etude>(c.s, c.nom, "etude.json") ?? ({} as Etude);
  const projet = await lireJson<{ brief?: string }>(c.s, c.nom, "projet.json") ?? {};
  const sources = `${etude.texteSource ?? ""} ${etude.titre ?? ""} ${etude.description ?? ""} ${projet.brief ?? ""}`;
  let derniere = "";
  const qui = await quiRepond(c.claude, "retouche");
  for (let essai = 1; essai <= 3; essai++) {
    c.journal?.(`retouche de la scène ${i + 1} : essai ${essai}/3, appel ${appelA(qui)}…`);
    try {
      const r = await appeler(c, "retouche", { film: f, index: i, demande, sources, ...(derniere ? { refus: derniere } : {}) }, `retouche de la scène ${i + 1} (essai ${essai})`);
      const brut = extraireJson(r.texte) as Record<string, unknown>;
      if (brut.type !== avant.type) throw new Error(`le type de la scène doit rester « ${avant.type} »`);
      const { film: g } = preparerFilm({ ...f, scenes: f.scenes.map((x, k) => (k === i ? garderFichiers(avant, brut) : x)) });
      const seule = { ...g, scenes: [g.scenes[i]] };
      const problemes = [
        ...chiffresNonSources(seule, sources).map((n) => `le chiffre « ${n} » n'apparaît pas dans le site ni dans le brief`),
        ...motsBannis(seule).map((m) => `mot banni : « ${m} »`),
        ...citationsNonSources(seule, sources).map((x) => `la citation « ${x} » n'est pas recopiée mot pour mot`),
      ];
      if (problemes.length) throw new Error(problemes.join(" ; "));
      // Contrôle de mise en page de la scène modifiée (comme `ms demande`), bloquant.
      const controle = await controler(c, g);
      const defauts = controle.defauts.filter((m) => m.startsWith(`scène ${i + 1} :`));
      if (defauts.length) throw new Error(`mise en page : ${defauts.join(" ; ")}`);
      await garderVersion(c.s, c.nom, i);
      const h = await ecrireStoryboard(c.s, c.nom, g);
      if (controle.lint) await ecrireLintProjet(c.s, c.nom, controle.lint);
      c.journal?.(`scène ${i + 1} modifiée (essai ${essai})`);
      return { scene: h.scenes[i], essais: essai };
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = raisonRefus(e);
      c.journal?.(`  essai ${essai}/3 refusé : ${couperPhrase(derniere, 400)}`);
    }
  }
  throw new Error(`modification impossible après 3 essais : ${derniere}`);
}

// ─── Doublage ──────────────────────────────────────────────────────────────

// Ce qui ne suit pas le film dans sa copie : rendus, voix (elles changent de langue), coûts, journal, travail en cours.
const NON_COPIES = /^(film\.mp4|vignette\.jpg|rendu\.json|lint\.json|planche\.png|couts\.json|travail\.log|CREDITS\.txt|film\.srt|film\.vtt|sous-titres\.(srt|vtt)|voix\/.*|rendus\/.*|web\/.*|historique\/.*)$/;

/** Copie doublée du projet dans une autre langue (`<nom>-<langue>`) ; rend le nom de la copie. */
export async function doublerProjet(c: ContexteClaude, code: string): Promise<string> {
  const cible = langueDepuis(code);
  if (!cible) throw new Error(`langue inconnue « ${code} » : ${Object.keys(LANGUES).join(", ")}`);
  const f = await lireFilm(c.s, c.nom);
  const projet = await lireJson<Record<string, unknown>>(c.s, c.nom, "projet.json") ?? {};
  const etude = await lireJson<{ langue?: string }>(c.s, c.nom, "etude.json") ?? {};
  const source: Langue = langueDepuis(String(projet.langue ?? etude.langue ?? "fr")) ?? "fr";
  if (source === cible) throw new Error(`le film est déjà en ${LANGUES[cible].nom}`);
  const copie = `${c.nom}-${cible}`.slice(0, 80);
  if ((await c.s.lister(copie)).length) throw new Error(`le projet « ${copie} » existe déjà : supprime-le d'abord`);
  c.journal?.(`doublage ${source} → ${cible} : appel ${appelA(await quiRepond(c.claude, "doublage"))}…`);
  const lignes: Parameters<typeof noterCoutProjet>[2][] = [];
  let traduit: Film;
  try {
    traduit = await traduireAvec(c.claude, f, source, cible, (l) => { lignes.push(l); });
  } catch (e) {
    // Pas de copie : les essais refusés ont quand même coûté, l'original les garde.
    for (const l of lignes) await noterCoutProjet(c.s, c.nom, l);
    throw e;
  }
  await copierProjet(c.s, c.nom, c.s, copie, (x) => !NON_COPIES.test(x));
  await ecrireStoryboard(c.s, copie, traduit);
  await ecrireJson(c.s, copie, "projet.json", { ...projet, langue: cible });
  for (const l of lignes) await noterCoutProjet(c.s, copie, l);
  oublierAppels(lignes);
  c.journal?.(`doublage fini : ${copie}`);
  return copie;
}
