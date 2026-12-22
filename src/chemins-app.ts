// Dossiers de l'app de bureau (lot 0.3), sans effet de bord : partagés par le moteur (src/chemins.ts) et par le
// processus principal d'Electron (app/principal/moteur.ts).
import { homedir } from "node:os";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

export const NOM_APP = "MotionStudio";

// Dossier de données de l'app, calculé comme Electron (app.getPath("userData") = appData + nom de l'app) : le serveur
// MCP, lancé par le Claude Code du client hors de l'app, retrouve ainsi les films de l'app.
export function donneesApp(plateforme: string = process.platform, maison: string = homedir(), env: Env = process.env): string {
  if (plateforme === "darwin") return join(maison, "Library/Application Support", NOM_APP);
  if (plateforme === "win32") return join(env.APPDATA ?? join(maison, "AppData/Roaming"), NOM_APP);
  return join(env.XDG_CONFIG_HOME ?? join(maison, ".config"), NOM_APP);
}

// Variables posées par l'app sur le moteur (processus principal d'Electron), ou retrouvées par le moteur regroupé
// quand il tourne seul (serveur MCP) : ressources, données, programmes, modèles, dossier de travail.
export function environnementApp(racine: string, donnees: string): Record<string, string> {
  return {
    MS_RACINE: racine,
    MS_DONNEES: donnees,
    MS_BINAIRES: join(racine, "binaires"),
    MS_MODELES: join(donnees, "modeles"),
    MS_TRAVAIL: join(donnees, "moteur"),
    MS_MOTEUR: join(racine, "scripts", "ms.js"),
    MS_MCP: join(racine, "scripts", "mcp.js"),
  };
}
