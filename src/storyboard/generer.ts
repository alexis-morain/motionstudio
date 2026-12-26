// Storyboard par Claude : l'étude du site entre, un film validé sort (storyboard.json + STORYBOARD.md).
// Claude ne choisit que les scènes et les textes ; la DA et les chemins viennent de l'étude.
import { appelA, quiRepond } from "../claude/designation";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { lireDuree, type ChoixDuree } from "../modeles";
import { join } from "node:path";
import { z } from "zod";
import { dureeFilmImages, FPS, type Film, type Scene } from "../film/schema";
import type { Etude } from "../etude/etudier";
import { preparerFilm, sansCodes } from "../rendu/preparer";
import { listerBibliotheque, RACINE_BIBLIOTHEQUE } from "../bibliotheque/bibliotheque";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { etudePourPrompt, type DonneesStoryboard } from "../prompts/storyboard";
import { couperPhrase } from "../progres";
import { storyboardMarkdown } from "./markdown";

// Lecture, assemblage et contrôles purs : assembler.ts (partagés avec le studio web, lot W7).
export { assembler, extraireJson, MAX_LIBRES, type Reglages } from "./assembler";
import { lireStructure, reglagesStructure } from "../modeles-structure";
import { sourcesStoryboard, verifierStoryboard, type Reglages } from "./assembler";

// STORYBOARD.md : pur, partagé avec le studio web (src/storyboard/markdown.ts).
export { storyboardMarkdown };

export type OptionsStoryboard = { modele?: string; voix?: boolean; reglages?: Reglages; bibliotheque?: string; duree?: ChoixDuree; langue?: string; marques?: string };

// Contrôle de mise en page (décision 3 : bloquant pendant la génération). Rend les défauts en clair, une phrase
// chacun ; un contrôle qui plante (navigateur, fichier) n'empêche pas le storyboard, il est signalé. MS_LINT=0 l'éteint.
export type ControleMiseEnPage = (dossier: string, f: Film) => Promise<string[]>;
// Écriture des scènes libres demandées par le storyboard (lot 1.3), remplaçable dans les tests. `claude` : la même
// branche que le storyboard.
export type EcrireLibres = (dossier: string, f: Film, claude?: Claude) => Promise<Film>;
// Scènes déjà écrites, par dossier, format et intention : un nouvel essai du storyboard ne les réécrit pas.
const dejaEcrites = new Map<string, Scene>();
const poserDejaEcrites = (dossier: string, f: Film): Film => ({ ...f, scenes: f.scenes.map((s) => {
  const connue = s.type === "libre" && !s.fichier ? dejaEcrites.get(`${dossier}|${f.format}|${s.intention}`) : undefined;
  return s.type === "libre" && connue?.type === "libre" && existsSync(join(dossier, connue.fichier ?? "")) ? { ...s, fichier: connue.fichier, props: connue.props } : s;
}) });
const ecrireLibresParDefaut: EcrireLibres = async (dossier, f, claude) => {
  const { ecrireSceneLibre } = await import("../libre/generer");
  let courant = poserDejaEcrites(dossier, f);
  // En série : une scène libre à la fois (un seul rendu d'aperçu à la fois sur la machine).
  for (let i = 0; i < courant.scenes.length; i++) {
    const s = courant.scenes[i];
    if (s.type !== "libre" || s.fichier) continue;
    const r = await ecrireSceneLibre(dossier, courant, i, { claude });
    if (!r.reussi && r.film === courant) throw r.arret ?? new Error(r.erreur ?? `scène libre ${i + 1} impossible`);
    courant = r.film;
    if (r.reussi) dejaEcrites.set(`${dossier}|${f.format}|${s.intention}`, courant.scenes[i]);
  }
  return courant;
};
export const controleParDefaut: ControleMiseEnPage = async (dossier, f) => {
  if (process.env.MS_LINT === "0") return [];
  const { ecrireLint, lintFilm, messagesLint } = await import("../rendu/lint");
  try {
    const r = await lintFilm(dossier, f);
    ecrireLint(dossier, f, r);
    return messagesLint(r);
  } catch (e) {
    console.log(`  contrôle de mise en page impossible : ${String(e).slice(0, 200)}`);
    return [];
  }
};

function ecrireStoryboard(dossier: string, f: Film, ajustements: string[]): void {
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sansCodes(f), null, 2));
  writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(f, ajustements));
}

export async function genererStoryboard(dossier: string, briefDonne: string, appel?: Claude | AppelTexte, options?: OptionsStoryboard,
  controle: ControleMiseEnPage = controleParDefaut, ecrireLibres: EcrireLibres = ecrireLibresParDefaut): Promise<Film> {
  // Claude : la branche du projet (locale, Worker, clé personnelle, MCP), ou celle donnée par l'appelant.
  const claude = commeClaude(appel ?? choisirClaude(dossier));
  let etude: Etude = JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8"));
  // Réglages du projet (modèle, voix, format, maquettes) : projet.json, écrit à la création.
  const projet = existsSync(join(dossier, "projet.json")) ? JSON.parse(readFileSync(join(dossier, "projet.json"), "utf8")) : {};
  // Sans site : la charte vient du sujet (lot 2.3), demandée une seule fois par projet.
  if (projet.sansSite && !etude.charteSujet) {
    const { charteDuSujet } = await import("../etude/charte-sujet");
    etude = await charteDuSujet(dossier, claude);
  }
  const brief = briefDonne || String(projet.brief ?? "");
  const opts: OptionsStoryboard = options ?? { modele: projet.modele, voix: !!projet.voixOff, duree: lireDuree(projet.duree), langue: projet.langue, reglages: { ...reglagesStructure(projet), format: projet.format, maquettes: projet.maquettes, voixOff: projet.voixOff ?? null } };
  if (opts.reglages) for (const k of Object.keys(opts.reglages) as (keyof Reglages)[]) if (opts.reglages[k] === undefined) delete opts.reglages[k];
  // Kit de marque (lot 5.1) : son ton et ses faits validés entrent dans le prompt ; les faits comptent comme sources.
  let marque: { sources: string; kit: DonneesStoryboard["marque"] } = { sources: "", kit: null };
  if (projet.marque) {
    const m = await import("../marques/marque");
    const k = m.lireMarque(String(projet.marque), opts.marques ?? m.RACINE_MARQUES);
    marque = { sources: m.sourcesDeMarque(k), kit: { nom: k.nom, ton: k.ton, faits: k.faits } };
  }
  // Brief guidé (lot 5.3) : ses champs ont leur place dans la consigne et comptent comme sources.
  const { lireBriefGuide, texteBriefGuide } = await import("./brief");
  const guide = lireBriefGuide(projet.briefGuide);
  const ctx = sourcesStoryboard(etude, brief, marque, guide);
  // Film de référence (lot 5.6) : l'ordre des plans, leurs durées et leurs transitions guident le storyboard.
  const { lireFicheReference } = await import("../reference/integrer");
  // Données de la route « storyboard » : le prompt est construit par la branche (sur la machine, ou par le service).
  const donnees: DonneesStoryboard = {
    etude: etudePourPrompt(etude), brief,
    options: { modele: opts.modele, voix: opts.voix, duree: opts.duree, langue: opts.langue, voixOff: opts.reglages?.voixOff ?? null },
    bibliotheque: listerBibliotheque(opts.bibliotheque ?? RACINE_BIBLIOTHEQUE).map(({ slug, meta }) => ({ slug, meta })),
    marque: marque.kit, briefGuide: guide, reference: lireFicheReference(dossier), structure: lireStructure(projet.structure),
  };
  let derniereErreur = "";
  const qui = await quiRepond(claude, "storyboard");

  for (let essai = 1; essai <= 3; essai++) {
    const etape = (quoi: string) => console.log(`storyboard : essai ${essai}/3, ${quoi}…`);
    try {
      etape(`appel ${appelA(qui)}`);
      const texte = await appelerEtNoter(claude, "storyboard", { ...donnees, ...(derniereErreur ? { refus: derniereErreur } : {}) },
        { dossier, quoi: `storyboard (essai ${essai})` });
      const notes: string[] = [];
      const { emplacementsNonSources } = await import("../bibliotheque/bibliotheque");
      let f = verifierStoryboard(etude, texte, { modele: opts.modele, voix: opts.voix, duree: opts.duree, reglages: opts.reglages }, ctx, notes,
        (g) => emplacementsNonSources(g, ctx.sources, opts.bibliotheque ?? RACINE_BIBLIOTHEQUE));
      for (const n of notes) console.log(`  ${n}`);
      const libres = f.scenes.filter((s) => s.type === "libre").length;
      if (libres) {
        const { poserBibliotheque, RACINE_BIBLIOTHEQUE } = await import("../bibliotheque/bibliotheque");
        f = poserBibliotheque(dossier, f, opts.bibliotheque ?? RACINE_BIBLIOTHEQUE);
        if (f.scenes.some((x) => x.type === "libre" && !x.fichier)) etape("écriture des scènes libres");
        try { f = await ecrireLibres(dossier, f, claude); } catch (e) {
          // Arrêt définitif (plafond du film, quota) pendant les scènes libres : le premier storyboard, payé, est gardé ;
          // ses scènes pas encore écrites le seront depuis le studio (ou ms libre). Un storyboard déjà là n'est pas touché.
          if (estDefinitive(e) && !existsSync(join(dossier, "storyboard.json"))) {
            try {
              const { film, ajustements } = preparerFilm(poserDejaEcrites(dossier, f));
              ecrireStoryboard(dossier, film, ajustements);
              console.log("  storyboard gardé, scènes libres à écrire");
            } catch { /* storyboard à revoir : c'est l'arrêt qui compte */ }
          }
          throw e;
        }
      }
      const { film: ajuste, ajustements } = preparerFilm(f);
      etape("contrôle de mise en page");
      const defauts = await controle(dossier, ajuste);
      if (defauts.length) throw new Error(`mise en page : ${defauts.join(" ; ")}`);
      ecrireStoryboard(dossier, ajuste, ajustements);
      console.log(`storyboard : ${ajuste.scenes.length} scènes, ${(dureeFilmImages(ajuste) / FPS).toFixed(1)} s (essai ${essai})`);
      for (const a of ajustements) console.log(`  ${a}`);
      return ajuste;
    } catch (e) {
      // Quota, plafond, crédits, session, mode MCP : réessayer ne changerait rien.
      if (estDefinitive(e)) throw e;
      derniereErreur = e instanceof z.ZodError ? z.prettifyError(e) : String(e);
      console.log(`  essai ${essai}/3 refusé : ${couperPhrase(derniereErreur, 400)}`);
    }
  }
  throw new Error(`storyboard impossible après 3 essais : ${derniereErreur}`);
}
