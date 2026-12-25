// Le moteur vu du processus principal (lot 0.3) : comment le lancer et ce qu'il écrit. Sans Electron, pour les tests.
// App empaquetée : Resources/moteur contient le runtime Bun (signé avec l'app), le moteur regroupé (scripts/ms.js,
// scripts/mcp.js), l'interface construite, les sources de la composition (moteur serveur), les programmes et les
// ressources (bruitages, musiques, polices). Depuis le dépôt : bun du système et scripts/ms.ts.
import { join } from "node:path";
import { environnementApp } from "../../src/chemins-app";

export type LancementMoteur = { runtime: string; script: string; travail: string; env: Record<string, string> };

export function envMoteur(o: {
  empaquetee: boolean; ressources?: string; depot?: string; donnees: string; plateforme: string; version: string; bun?: string;
  bureau?: { url: string; jeton: string };
}): LancementMoteur {
  const racine = o.empaquetee ? join(o.ressources!, "moteur") : o.depot!;
  const env: Record<string, string> = { ...environnementApp(racine, o.donnees) };
  if (!o.empaquetee) {
    env.MS_MOTEUR = join(racine, "scripts", "ms.ts");
    env.MS_MCP = join(racine, "scripts", "mcp.ts");
    // L'app est toujours une version publique (bac à sable des scènes libres, essais refusés), aussi lancée depuis le
    // dépôt : le moteur des sources écoute MS_APP_PUBLIQUE. L'app empaquetée a ces constantes figées dans son moteur.
    env.MS_APP_PUBLIQUE = "1";
  }
  env.MS_VERSION = `MotionStudio ${o.version}`;
  // Décision W-9 : le film est rendu par le moteur web, dans une fenêtre de l'app ; le moteur serveur en secours.
  env.MS_MOTEUR_RENDU = "web";
  env.MS_NAVIGATEUR = "electron";
  if (o.bureau) { env.MS_BUREAU = o.bureau.url; env.MS_BUREAU_JETON = o.bureau.jeton; }
  return {
    runtime: o.empaquetee ? join(racine, o.plateforme === "win32" ? "bun.exe" : "bun") : (o.bun ?? "bun"),
    script: env.MS_MOTEUR,
    travail: env.MS_TRAVAIL,
    env,
  };
}

export type LigneMoteur = { studio?: string; progres?: { quoi: string; part: number }; chrome?: string; travaux?: number };

// Lignes du moteur que l'app lit : adresse du studio (boucle locale seulement), travaux en cours, progression, chemins installés.
export function lireLigneMoteur(ligne: string): LigneMoteur {
  const studio = ligne.match(/^MS_STUDIO=(http:\/\/127\.0\.0\.1:\d+)$/);
  if (studio) return { studio: studio[1] };
  const travaux = ligne.match(/^MS_TRAVAUX=(\d+)$/);
  if (travaux) return { travaux: Number(travaux[1]) };
  const progres = ligne.match(/^PROGRES (\w+) ([\d.]+)$/);
  if (progres) return { progres: { quoi: progres[1], part: Number(progres[2]) } };
  const chrome = ligne.match(/^CHROME=(.+)$/);
  if (chrome) return { chrome: chrome[1] };
  return {};
}
