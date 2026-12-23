// Branche « fournisseur » du moteur (lot F2) : la config vient de l'environnement (MS_FOURNISSEUR, MS_MODELE_*) et de
// projet.json (« fournisseur »), la clé de MS_CLE_<ID> ou de la variable usuelle, les images du disque. Jamais de clé dans
// projet.json : ce fichier se copie, se partage, se sauvegarde.
//   MS_CLAUDE=fournisseur  MS_FOURNISSEUR=<id>  [MS_FOURNISSEUR_URL]  [MS_MODELE_STANDARD] [MS_MODELE_FORT]
//   [MS_MODELE_<ROUTE>]  [MS_MODELE_VISION=0|1]  [MS_MODELE_CONTEXTE=<jetons>]  [MS_MODELE_CODE=0|1]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROUTES_CLAUDE, type Route } from "../prompts";
import { contientCle } from "./garde-cle";
import { imagesJointes } from "./images";
import { CATALOGUE, cleDe, fournisseurDe, origineAutorisee, type ProfilModele } from "./fournisseurs";
import { claudeFournisseur, type ConfigFournisseur, type OptionsFournisseur } from "./fournisseur-commun";
import type { Claude } from "./types";

export { claudeFournisseur, reinitialiserProfilsOpenRouter, testerFournisseur, type ConfigFournisseur, type OptionsFournisseur } from "./fournisseur-commun";

type Env = Record<string, string | undefined>;
const NOM_DE_CLE = /^(cle|clé|key|api_?key|apikey|token|secret|password|mot_?de_?passe|authorization)$/i;

/** Section « fournisseur » de projet.json, refusée si elle porte une clé. */
function lireProjet(dossier?: string): { id?: string; standard?: string; fort?: string } {
  const f = dossier ? join(dossier, "projet.json") : "";
  if (!f || !existsSync(f)) return {};
  let section: unknown;
  try { section = JSON.parse(readFileSync(f, "utf8")).fournisseur; } catch { return {}; }
  if (!section || typeof section !== "object") return {};
  for (const [k, v] of Object.entries(section as Record<string, unknown>)) {
    if (NOM_DE_CLE.test(k) || (typeof v === "string" && contientCle(v))) {
      throw new Error(`projet.json ne porte jamais de clé (« fournisseur.${k} ») : la mettre dans MS_CLE_<FOURNISSEUR> (ou dans les réglages de l'app) et la retirer de ${f}`);
    }
  }
  const s = section as Record<string, unknown>;
  const texte = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : undefined);
  return { id: texte(s.id), standard: texte(s.standard), fort: texte(s.fort) };
}

/** Config du fournisseur : projet.json d'abord, puis l'environnement. Erreur claire si elle est incomplète ou dangereuse. */
export function lireConfigFournisseur(dossier: string | undefined, env: Env = process.env): ConfigFournisseur {
  const p = lireProjet(dossier);
  const id = p.id ?? env.MS_FOURNISSEUR;
  if (!id) throw new Error(`fournisseur non choisi : MS_FOURNISSEUR=<${CATALOGUE.map((f) => f.id).join("|")}> (ou « fournisseur.id » dans projet.json)`);
  const f = fournisseurDe(id);
  if (!f) throw new Error(`fournisseur « ${id} » inconnu : ${CATALOGUE.map((x) => x.id).join(", ")}`);
  const url = env.MS_FOURNISSEUR_URL || undefined;
  if (url) {
    if (f.urlBase && !f.local) throw new Error(`adresse de ${f.nom} fixe : MS_FOURNISSEUR_URL ne sert qu'à « compatible », Ollama et LM Studio`);
    if (f.local && !origineAutorisee(f, url)) throw new Error(`MS_FOURNISSEUR_URL (${url}) : ${f.nom} ne se joint que sur la machine ou le réseau local`);
    if (!f.urlBase && !origineAutorisee(f, url, url)) throw new Error(`MS_FOURNISSEUR_URL (${url}) : une adresse https est nécessaire (http seulement vers un serveur local)`);
  } else if (!f.urlBase) {
    throw new Error(`${f.nom} : donner l'adresse du serveur dans MS_FOURNISSEUR_URL (https://…/v1)`);
  }
  const parRoute: Partial<Record<Route, string>> = {};
  for (const r of ROUTES_CLAUDE) { const m = env[`MS_MODELE_${r.toUpperCase()}`]; if (m) parRoute[r] = m; }
  const profil: ProfilModele = {};
  if (env.MS_MODELE_VISION === "0" || env.MS_MODELE_VISION === "1") profil.vision = env.MS_MODELE_VISION === "1";
  if (env.MS_MODELE_CODE === "0" || env.MS_MODELE_CODE === "1") profil.code = env.MS_MODELE_CODE === "1";
  const ctx = Number(env.MS_MODELE_CONTEXTE);
  if (env.MS_MODELE_CONTEXTE && Number.isFinite(ctx) && ctx > 0) profil.contexte = Math.floor(ctx);
  return {
    id, ...(url ? { url } : {}),
    ...((p.standard ?? env.MS_MODELE_STANDARD) ? { standard: p.standard ?? env.MS_MODELE_STANDARD } : {}),
    ...((p.fort ?? env.MS_MODELE_FORT) ? { fort: p.fort ?? env.MS_MODELE_FORT } : {}),
    ...(Object.keys(parRoute).length ? { parRoute } : {}),
    ...(Object.keys(profil).length ? { declare: profil } : {}),
  };
}

/** Le Claude de la branche « fournisseur » du moteur : config et clé lues dans l'environnement, images sur le disque. */
export function claudeFournisseurDeEnv(dossier: string | undefined, env: Env = process.env, options: OptionsFournisseur = {}): Claude {
  const config = lireConfigFournisseur(dossier, env);
  const f = fournisseurDe(config.id)!;
  return claudeFournisseur(config, { cle: cleDe(f, env) ?? null, images: imagesJointes, ...options });
}
