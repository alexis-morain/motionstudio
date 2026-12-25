// Chemins et programmes du moteur (lot 0.3). Dans le dépôt, rien ne change : racine = le dépôt, programmes cherchés
// dans le PATH, `bun scripts/ms.ts`. Dans l'app de bureau, le processus principal d'Electron passe au moteur :
//   MS_RACINE    ressources en lecture seule (moteur regroupé, ui/dist, ui/rendu/dist, bruitages, musiques, polices,
//                sources de la composition pour le moteur serveur) ;
//   MS_DONNEES   données de l'utilisateur (films, marques, bibliothèque), dans app.getPath("userData") ;
//   MS_BINAIRES  ffmpeg, ffprobe, yt-dlp, whisper-cli embarqués pour la plateforme ;
//   MS_MODELES   modèle whisper téléchargé au premier besoin ;
//   MS_MOTEUR    le moteur regroupé (ms.js), lancé par le runtime Bun embarqué (process.execPath).
// Fonctions pures (environnement passé en argument) pour les tests ; constantes calculées une fois pour le moteur.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { donneesApp, dossierDesFilms, environnementApp } from "./chemins-app";

export { donneesApp, dossierDesFilms, environnementApp, FICHIER_DOSSIER_FILMS, NOM_APP } from "./chemins-app";

type Env = Record<string, string | undefined>;
export type Programme = "ffmpeg" | "ffprobe" | "yt-dlp" | "whisper-cli";

const valeur = (env: Env, nom: string) => (env[nom] ? env[nom] : undefined);

export const racineMoteur = (env: Env, depot: string) => valeur(env, "MS_RACINE") ?? depot;
export const dossierDonnees = (env: Env, racine: string) => valeur(env, "MS_DONNEES") ?? racine;

// Programme embarqué par l'app s'il est là, sinon son nom (cherché dans le PATH par spawn, comme avant).
export function programme(nom: Programme, env: Env = process.env, existe: (f: string) => boolean = existsSync, plateforme: string = process.platform): string {
  const dossier = valeur(env, "MS_BINAIRES");
  if (dossier) {
    const f = join(dossier, plateforme === "win32" ? `${nom}.exe` : nom);
    if (existe(f)) return f;
  }
  return nom;
}

// Remplace `which` (absent sous Windows) : programme embarqué, ou trouvé dans le PATH par Bun.which.
export function programmePresent(nom: string, env: Env = process.env, existe: (f: string) => boolean = existsSync,
  chercher: (n: string) => string | null = (n) => Bun.which(n), plateforme: string = process.platform): boolean {
  const dossier = valeur(env, "MS_BINAIRES");
  if (dossier && existe(join(dossier, plateforme === "win32" ? `${nom}.exe` : nom))) return true;
  return chercher(nom) !== null;
}

// Lancer le moteur dans un processus à part (travaux du studio, étude à part, MCP) : le runtime qui tourne déjà
// (bun du PATH dans le dépôt, bun embarqué dans l'app ; jamais « bun » cherché dans un PATH d'app graphique).
// Moteur regroupé de l'app (.js) : --no-install, sinon Bun irait chercher un paquet manquant sur le réseau ou dans son
// cache global au lieu d'échouer (vu le 8/12 : remotion chargé depuis ~/.bun/install/cache).
export function commandeMoteur(env: Env, racine: string, runtime: string = process.execPath): string[] {
  const script = valeur(env, "MS_MOTEUR") ?? join(racine, "scripts/ms.ts");
  return script.endsWith(".js") ? [runtime, "--no-install", script] : [runtime, script];
}

export const modeleWhisper = (env: Env, maison: string = homedir()) =>
  join(valeur(env, "MS_MODELES") ?? join(maison, ".cache/whisper"), "ggml-small.bin");

// Moteur regroupé de l'app (scripts/ms.js ou scripts/mcp.js, à côté d'app.json) lancé sans les variables de l'app :
// il les retrouve lui-même. Sans effet dans le dépôt.
const racineParDefaut = join(import.meta.dir, "..");
if (!process.env.MS_RACINE && existsSync(join(racineParDefaut, "app.json"))) {
  for (const [k, v] of Object.entries(environnementApp(racineParDefaut, donneesApp()))) process.env[k] ??= v;
}

export const RACINE = racineMoteur(process.env, racineParDefaut);
export const DONNEES = dossierDonnees(process.env, RACINE);
export const FILMS = dossierDesFilms(process.env, DONNEES);
export const dansLApp = () => !!process.env.MS_RACINE;

// Dossier de travail des processus du moteur : Remotion y cherche son Chrome (node_modules/.remotion) et y met le
// cache webpack, à partir du dossier courant. Dans l'app, un dossier inscriptible de userData (les ressources de
// l'app sont en lecture seule, et signées).
export const dossierTravail = (env: Env, racine: string) => valeur(env, "MS_TRAVAIL") ?? racine;
export const TRAVAIL = dossierTravail(process.env, RACINE);

// Ouvrir une adresse dans le navigateur du système (studio lancé hors de l'app).
export function commandeOuvrir(url: string, plateforme: string = process.platform): string[] {
  if (plateforme === "darwin") return ["open", url];
  if (plateforme === "win32") return ["cmd", "/c", "start", "", url];
  return ["xdg-open", url];
}

// Chrome lancé par Playwright (étude, visite filmée) : dans l'app, le chrome-headless-shell que Remotion télécharge au
// premier lancement, piloté aussi par Playwright (essayé le 8/12 : Playwright 1.61 et Chrome 158) ; un seul Chrome.
export const optionsChromium = (env: Env = process.env): { executablePath?: string } => (valeur(env, "MS_CHROME") ? { executablePath: env.MS_CHROME } : {});
