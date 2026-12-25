// Moteur de rendu d'un film (décision W-9, lot 0.3). Hors de l'app : le moteur serveur (@remotion/renderer) par
// défaut, le moteur web sur demande (`--moteur web`, W2). Dans l'app de bureau, qui pose MS_MOTEUR_RENDU=web et
// MS_NAVIGATEUR=electron : la page de rendu dans une fenêtre de l'app (Chromium d'Electron), le moteur serveur en
// secours si le rendu web échoue. Pur, pour les tests.
import { preferences } from "../preferences-commun";

type Env = Record<string, string | undefined>;
export type Choix = { moteur: "serveur" | "web"; navigateur: string; secours: boolean };

/** L'environnement du rendu avec le moteur choisi par l'utilisateur (Réglages › Génération), s'il en a choisi un. */
export const envDuRendu = (env: Env): Env => { const r = preferences().rendu; return r ? { ...env, MS_MOTEUR_RENDU: r } : env; };

export function choisirMoteur(o: { moteur?: string; navigateur?: string }, env: Env): Choix {
  const moteur = o.moteur ?? env.MS_MOTEUR_RENDU ?? "serveur";
  if (moteur !== "serveur" && moteur !== "web") throw new Error(`moteur « ${moteur} » : serveur ou web`);
  const navigateur = o.navigateur ?? env.MS_NAVIGATEUR ?? "chrome";
  if (moteur === "web" && navigateur === "electron" && !env.MS_BUREAU) throw new Error("navigateur « electron » : seulement dans l'app de bureau MotionStudio");
  return { moteur, navigateur, secours: moteur === "web" && !o.moteur && env.MS_MOTEUR_RENDU === "web" };
}

// Demande au processus principal de l'app d'ouvrir la page de rendu (servie par le moteur) dans une fenêtre cachée de
// l'app, en mode automatique : la page rend seule et renvoie son bilan au moteur (même chemin que Safari).
// Lot 1.3 (quatrième retour du checker) : `temoin`, le témoin HttpOnly du serveur de rendu local, que l'app pose dans
// la session de la fenêtre avant de l'ouvrir.
export function demandeFenetre(env: Env, page: string, qualite: string, o: { temoin?: string } = {}): { url: string; init: RequestInit } {
  return {
    url: `${env.MS_BUREAU}/rendu`,
    init: { method: "POST", headers: { "content-type": "application/json", "x-ms-bureau": env.MS_BUREAU_JETON ?? "" },
      body: JSON.stringify({ page: `${page}/?auto=1&qualite=${encodeURIComponent(qualite)}`, ...(o.temoin ? { temoin: o.temoin } : {}) }) },
  };
}
