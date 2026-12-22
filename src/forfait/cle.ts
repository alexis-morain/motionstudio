// Version publique et essais (navigateur et Bun). Une version publique (app Electron, studio web en ligne) est
// construite avec une constante :
//   bun build --compile --define __MS_APP_PUBLIQUE__=true
//   vite : define { __MS_APP_PUBLIQUE__: "true" }
// Dans une version publique, l'environnement ne peut pas couper le mode public. Il sert au bac à sable des scènes
// libres, au refus des essais et aux fournisseurs de médias (src/medias, src/musique, src/voix). Il n'y a plus de clé de
// forfait : le rendu est le même partout (src/forfait/decision.ts). Hors version publique (le moteur lancé depuis ses
// sources), MS_APP_PUBLIQUE=1 met en mode public (essais, tests).
declare const __MS_APP_PUBLIQUE__: boolean | undefined;

type Environnement = Record<string, string | undefined>;
const envProcessus = (): Environnement => (typeof process !== "undefined" && process.env ? process.env : {});

export const versionPublique = (): boolean => typeof __MS_APP_PUBLIQUE__ !== "undefined" && __MS_APP_PUBLIQUE__ === true;

export const modePublic = (env: Environnement = envProcessus()): boolean => versionPublique() || env.MS_APP_PUBLIQUE === "1";
