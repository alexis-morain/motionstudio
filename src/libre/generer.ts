// Boucle d'écriture d'une scène libre (lot 1.3) sur le disque : contexte lu dans le dossier du film, code écrit dans
// libres/, coûts dans couts.json, aperçu Remotion et branche Claude du projet par défaut. La boucle elle-même, sans
// disque, est dans boucle.ts (partagée avec le studio web, lot W7).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ajouterPoste, ecrireCouts, lireCouts } from "../couts";
import type { Film, Format } from "../film/schema";
import type { EtudeLibre as Etude } from "../prompts/libre";
import type { Claude } from "../claude/types";
import { boucleSceneLibre, type Outils, type ResultatLibre } from "./boucle";
export { consigneLibre, consigneRelecture } from "../prompts/libre";
export { ESSAI_SIMPLIFICATION, ESSAIS, extraireCodeEtProps, extraireIntention, FORMATS, modeleDeLEssai, slugIntention, type ImageVue, type Modele, type Outils, type ResultatLibre, type RetourClaude } from "./boucle";

function lireContexte(dossier: string): { etude: Etude; brief: string } {
  const lire = (n: string) => (existsSync(join(dossier, n)) ? JSON.parse(readFileSync(join(dossier, n), "utf8")) : {});
  const etude = lire("etude.json") as Etude;
  return { etude, brief: String(lire("projet.json").brief ?? "") };
}

// `modification` : une demande d'Alexis sur une scène déjà écrite (lot 3.1) ; le code actuel part avec la demande.
export async function ecrireSceneLibre(dossier: string, f: Film, index: number, options: {
  outils?: Outils; claude?: Claude; formats?: Format[]; journal?: (m: string) => void; modification?: { demande: string; code: string };
} = {}): Promise<ResultatLibre> {
  if (f.scenes[index]?.type !== "libre") throw new Error(`la scène ${index + 1} n'est pas une scène libre`);
  const outils = options.outils ?? (await import("./outils")).outilsReels(options.claude ?? (await import("../claude")).choisirClaude(dossier));
  return boucleSceneLibre(f, index, {
    outils, dossier, contexte: lireContexte(dossier), formats: options.formats, journal: options.journal, modification: options.modification,
    ecrireCode: (fichier, code) => { mkdirSync(dirname(join(dossier, fichier)), { recursive: true }); writeFileSync(join(dossier, fichier), code); },
    noter: (l) => ecrireCouts(dossier, ajouterPoste(lireCouts(dossier), { ...l, poste: "claude", devise: "USD" })),
  });
}
