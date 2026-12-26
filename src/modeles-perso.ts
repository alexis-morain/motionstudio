// Mes modèles (lot C3) : mes-modeles/<slug>.json, un fichier par modèle, dans les données de l'utilisateur. Un film créé
// depuis un modèle en garde une copie dans projet.json : supprimer le modèle ne change aucun film.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DONNEES } from "./chemins";
import { film, type Film } from "./film/schema";
import { MODELES, type Modele } from "./modeles";
import { dureeDeStructure, lireStructure, structureDuFilm, type Structure } from "./modeles-structure";

export const RACINE_MODELES = join(DONNEES, "mes-modeles");
const PREFIXE = "perso-";
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
type Fichier = { nom: string; base: string; format: Film["format"]; maquettes: Film["maquettes"]; voix: boolean; structure: Structure };
export type ModelePerso = Modele & { perso: true; maquettes: Film["maquettes"]; scenes: number };

function lire(slug: string, racine: string): Fichier | null {
  if (!SLUG.test(slug)) return null;
  try {
    const x = JSON.parse(readFileSync(join(racine, `${slug}.json`), "utf8"));
    const structure = lireStructure(x.structure);
    if (!structure || typeof x.nom !== "string" || !["16:9", "4:5", "1:1", "9:16"].includes(x.format)) return null;
    return { nom: x.nom.slice(0, 60), base: Object.hasOwn(MODELES, x.base) ? x.base : "lancement", format: x.format, maquettes: x.maquettes === "3d" ? "3d" : "plat", voix: x.voix === true, structure };
  } catch { return null; }
}

export function enregistrerModele(dossierFilm: string, nom: string, racine = RACINE_MODELES): { cle: string } {
  const propre = String(nom ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!propre) throw new Error("donne un nom au modèle");
  const json = (f: string) => JSON.parse(readFileSync(join(dossierFilm, f), "utf8"));
  if (!existsSync(join(dossierFilm, "storyboard.json"))) throw new Error("pas encore de storyboard : rien à garder comme modèle");
  const f = film.parse(json("storyboard.json"));
  const projet = existsSync(join(dossierFilm, "projet.json")) ? json("projet.json") : {};
  const voulu = propre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "modele";
  mkdirSync(racine, { recursive: true });
  let slug = voulu;
  for (let i = 2; existsSync(join(racine, `${slug}.json`)); i++) slug = `${voulu}-${i}`;
  const contenu: Fichier = { nom: propre, base: Object.hasOwn(MODELES, projet.modele) ? projet.modele : "lancement", format: f.format, maquettes: f.maquettes, voix: !!f.voixOff, structure: structureDuFilm(f) };
  writeFileSync(join(racine, `${slug}.json`), JSON.stringify(contenu, null, 2));
  return { cle: PREFIXE + slug };
}

export function listerModelesPerso(racine = RACINE_MODELES): Record<string, ModelePerso> {
  if (!existsSync(racine)) return {};
  const sortie: Record<string, ModelePerso> = {};
  for (const fichier of readdirSync(racine).filter((x) => x.endsWith(".json")).sort()) {
    const slug = fichier.slice(0, -5);
    const m = lire(slug, racine);
    if (!m) continue;
    const d = dureeDeStructure(m.structure);
    sortie[PREFIXE + slug] = { nom: m.nom, description: "", consigne: "", duree: [Math.round(d * 0.9), Math.round(d * 1.1)], format: m.format, voix: m.voix, perso: true, maquettes: m.maquettes, scenes: m.structure.scenes.length };
  }
  return sortie;
}

/** Pose un modèle (du studio ou personnel) dans les réglages d'un projet ; format, appareils et durée déjà choisis restent. */
export function poserModele<P extends Record<string, any>>(projet: P, cle: string, racine = RACINE_MODELES): P & { modele: string } {
  const { structure: _s, modelePerso: _n, ...reste } = projet;
  if (Object.hasOwn(MODELES, cle)) return { ...(reste as P), modele: cle };
  const m = cle.startsWith(PREFIXE) ? lire(cle.slice(PREFIXE.length), racine) : null;
  if (!m) throw new Error(`modèle inconnu « ${cle} »`);
  const duree = reste.duree === undefined || reste.duree === null || reste.duree === "auto" ? dureeDeStructure(m.structure) : reste.duree;
  return { ...(reste as P), modele: m.base, modelePerso: m.nom, format: reste.format ?? m.format, maquettes: reste.maquettes ?? m.maquettes, duree, structure: m.structure };
}

export function supprimerModele(cle: string, racine = RACINE_MODELES): void {
  const slug = cle.startsWith(PREFIXE) ? cle.slice(PREFIXE.length) : "";
  if (!SLUG.test(slug) || !existsSync(join(racine, `${slug}.json`))) throw new Error(`modèle inconnu « ${cle} »`);
  mkdirSync(join(racine, ".corbeille"), { recursive: true });
  renameSync(join(racine, `${slug}.json`), join(racine, ".corbeille", `${slug}-${Date.now()}.json`));
}
