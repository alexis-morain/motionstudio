// Modifier une scène en le demandant (lot 3.1). Claude reçoit la scène, l'étude et la demande ; la scène revient
// validée par le schéma, les contrôles de chiffres et de mots, et le contrôle de mise en page (bloquant). Ses fichiers
// (captures, images, vidéo) restent ceux du film ; sa voix n'est refaite que si son texte change. Une scène libre
// repasse par la boucle d'écriture de 1.3. Chaque modification garde la version d'avant dans historique/.
import { appelA, quiRepond } from "../claude/designation";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Film, Scene } from "../film/schema";
import type { ResultatLibre } from "../libre/generer";
import { preparerFilm, sansCodes } from "../rendu/preparer";
import { chiffresNonSources, citationsNonSources, motsBannis } from "./controles";
import { controleParDefaut, extraireJson, storyboardMarkdown, type ControleMiseEnPage } from "./generer";
import { couperPhrase } from "../progres";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";

// Ce qui relève des réglages du film, pas d'une scène : renvoyé vers le bon onglet.
const GLOBALES: [RegExp, string][] = [
  [/\b(9:16|16:9|4:5|1:1|format|vertical|carré|paysage)\b/i, "le format se change en haut du studio (ou --format)"],
  [/\bvoix off\b|\bvoix (de|d’|d')?\s?(femme|homme)|\bchange[rz]? la voix\b/i, "la voix se règle dans l’onglet Audio"],
  [/\bdurée du film\b|\bfilm (plus )?(court|long)\b/i, "la durée du film se règle à la création ou dans les durées des scènes"],
  [/\bmusique\b/i, "la musique se choisit dans l’onglet Export"],
];
export function demandeGlobale(demande: string): string | null {
  return GLOBALES.find(([r]) => r.test(demande))?.[1] ?? null;
}

// Champs de fichiers d'une scène : gardés tels quels, le modèle ne choisit pas les fichiers.
function garderFichiers(avant: Scene, apres: Record<string, unknown>): Record<string, unknown> {
  const r = { ...apres };
  for (const k of ["capture", "desktop", "mobile", "image", "fichier", "debut"] as const) if (k in avant) r[k] = (avant as Record<string, unknown>)[k];
  if (avant.type === "sections" && Array.isArray(r.cartes)) {
    r.cartes = (r.cartes as { legende?: string }[]).map((c, i) => ({ ...c, image: avant.cartes[Math.min(i, avant.cartes.length - 1)].image }));
  }
  const voix = r.voix as { texte?: string } | undefined;
  if (avant.voix?.texte && voix?.texte === avant.voix.texte) r.voix = avant.voix; // même texte : même fichier, même durée
  else if (voix?.texte) r.voix = { texte: voix.texte };
  return r;
}

function ecrire(dossier: string, f: Film, ajustements: string[] = []) {
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sansCodes(f), null, 2));
  writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(f, ajustements));
}

function garderVersion(dossier: string, i: number) {
  mkdirSync(join(dossier, "historique"), { recursive: true });
  // Numéro d'ordre d'abord : le tri des noms suit l'ordre des modifications, même dans la même milliseconde.
  const n = readdirSync(join(dossier, "historique")).filter((x) => x.endsWith(".json")).length + 1;
  const nom = `${String(n).padStart(4, "0")}-${new Date().toISOString().replace(/[:.]/g, "-")}-scene-${i + 1}.json`;
  copyFileSync(join(dossier, "storyboard.json"), join(dossier, "historique", nom));
}

// Remet la version d'avant la dernière modification ; rend ce qui a été annulé, en clair.
export function annulerDerniere(dossier: string): string {
  const rep = join(dossier, "historique");
  const versions = existsSync(rep) ? readdirSync(rep).filter((n) => n.endsWith(".json")).sort() : [];
  const derniere = versions.at(-1);
  if (!derniere) throw new Error("rien à annuler");
  const { film, ajustements } = preparerFilm(JSON.parse(readFileSync(join(rep, derniere), "utf8")));
  ecrire(dossier, film, ajustements);
  rmSync(join(rep, derniere));
  const quoi = derniere.match(/-scene-(\d+)\.json$/)?.[1];
  const version = derniere.match(/-avant-v(\d+)\.json$/)?.[1];
  return quoi ? `modification annulée (scène ${quoi})` : version ? `retour à la version ${version} annulé` : "modification annulée";
}

type Options = {
  appel?: Claude | AppelTexte;
  controle?: ControleMiseEnPage;
  ecrireLibre?: (dossier: string, f: Film, i: number, m: { demande: string; code: string }) => Promise<ResultatLibre>;
};

export async function modifierScene(dossier: string, i: number, demande: string, options: Options = {}): Promise<{ scene: Scene; essais: number }> {
  const globale = demandeGlobale(demande);
  if (globale) throw new Error(`demande qui touche tout le film : ${globale}`);
  const { film: f } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const avant = f.scenes[i];
  if (!avant) throw new Error(`scène ${i + 1} hors du film (1 à ${f.scenes.length})`);
  const controle = options.controle ?? controleParDefaut;

  if (avant.type === "libre" && avant.fichier) {
    const code = readFileSync(join(dossier, avant.fichier), "utf8");
    const claude = options.appel ? commeClaude(options.appel) : undefined;
    const ecrireLibre = options.ecrireLibre ?? (async (d, g, k, m) => (await import("../libre/generer")).ecrireSceneLibre(d, g, k, { modification: m, claude }));
    const r = await ecrireLibre(dossier, f, i, { demande, code });
    if (!r.reussi) throw r.arret ?? new Error(r.erreur ?? "scène libre : modification impossible");
    garderVersion(dossier, i);
    const { film: g, ajustements } = preparerFilm(sansCodes(r.film));
    ecrire(dossier, g, ajustements);
    return { scene: g.scenes[i], essais: r.essais };
  }

  const etude = existsSync(join(dossier, "etude.json")) ? JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8")) : {};
  const projet = existsSync(join(dossier, "projet.json")) ? JSON.parse(readFileSync(join(dossier, "projet.json"), "utf8")) : {};
  const sources = `${etude.texteSource ?? ""} ${etude.titre ?? ""} ${etude.description ?? ""} ${projet.brief ?? ""}`;
  const claude = commeClaude(options.appel ?? choisirClaude(dossier));
  let derniere = "";
  const qui = await quiRepond(claude, "retouche");
  for (let essai = 1; essai <= 3; essai++) {
    try {
      console.log(`retouche de la scène ${i + 1} : essai ${essai}/3, appel ${appelA(qui)}…`);
      const texte = await appelerEtNoter(claude, "retouche", { film: f, index: i, demande, sources, ...(derniere ? { refus: derniere } : {}) },
        { dossier, quoi: `retouche de la scène ${i + 1} (essai ${essai})` });
      const brut = extraireJson(texte) as Record<string, unknown>;
      if (brut.type !== avant.type) throw new Error(`le type de la scène doit rester « ${avant.type} »`);
      const candidat = { ...f, scenes: f.scenes.map((s, k) => (k === i ? garderFichiers(avant, brut) : s)) };
      const { film: g, ajustements } = preparerFilm(candidat);
      const seule = { ...g, scenes: [g.scenes[i]] };
      const problemes = [
        ...chiffresNonSources(seule, sources).map((n) => `le chiffre « ${n} » n'apparaît pas dans le site ni dans le brief`),
        ...motsBannis(seule).map((m) => `mot banni : « ${m} »`),
        ...citationsNonSources(seule, sources).map((c) => `la citation « ${c} » n'est pas recopiée mot pour mot`),
      ];
      if (problemes.length) throw new Error(problemes.join(" ; "));
      const defauts = (await controle(dossier, g)).filter((m) => m.startsWith(`scène ${i + 1} :`));
      if (defauts.length) throw new Error(`mise en page : ${defauts.join(" ; ")}`);
      garderVersion(dossier, i);
      ecrire(dossier, g, ajustements);
      console.log(`scène ${i + 1} modifiée (essai ${essai})`);
      return { scene: g.scenes[i], essais: essai };
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error)?.message ?? e);
      console.log(`  essai ${essai}/3 refusé : ${couperPhrase(derniere, 400)}`);
    }
  }
  throw new Error(`modification impossible après 3 essais : ${derniere}`);
}
