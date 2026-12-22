// Garde de construction d'une version publique. Le moteur lancé depuis ses sources n'est pas une version publique ;
// une version publique (app Electron, studio web en ligne) est construite avec __MS_APP_PUBLIQUE__=true. Le rendu est le
// même dans les deux (projet libre : ni filigrane, ni limite) ; la constante garde le bac à sable des scènes libres et
// le refus des essais. Le script d'empaquetage de l'app et la construction du studio web passent par ici :
//   bun scripts/construire-public.ts moteur <sortie>   binaire compilé du moteur (bun build --compile)
//   constantesPubliques()                              les --define à donner à bun build ; `defineVite()` pour Vite
import { join } from "node:path";
import { sansEssais } from "./constantes-publiques";

const RACINE = join(import.meta.dir, "..");

export function constantesPubliques(): string[] {
  sansEssais(); // jamais de version publique construite avec MS_ESSAIS=1 (lot W7)
  return ["--define", "__MS_APP_PUBLIQUE__=true", "--define", "__MS_ESSAIS__=false"];
}
/** Les mêmes constantes pour Vite : voir defineDuBuild (scripts/constantes-publiques.ts), branché dans les configurations. */
export function defineVite(): Record<string, string> {
  sansEssais();
  return { __MS_ESSAIS__: "false", __MS_APP_PUBLIQUE__: "true" };
}

function executer(cmd: string[], env?: Record<string, string>) {
  const r = Bun.spawnSync(cmd, { cwd: RACINE, stdout: "pipe", stderr: "pipe", env: { ...process.env, ...env } });
  if (r.exitCode !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")} : ${r.stderr.toString().slice(-800)}`);
  return r.stdout.toString();
}

/** Bundle de la sonde avec ces constantes (essais du garde). */
export function construireSonde(sortie: string, constantes: string[]): string {
  executer(["bun", "build", join(RACINE, "scripts/sonde-publique.ts"), "--target", "bun", "--outfile", sortie, ...constantes]);
  return sortie;
}

export type Sonde = { public: boolean };
/** Lance un bundle et lit sa sonde. */
export function sonder(cible: string, env: Record<string, string> = {}): Sonde {
  const ligne = executer(["bun", cible], env).trim().split("\n").at(-1)!;
  return JSON.parse(ligne);
}

export function controlerConstruction(s: Sonde): string | null {
  return s.public ? null : "construction refusée : pas une version publique (__MS_APP_PUBLIQUE__ non posée)";
}

/** Moteur compilé pour la plateforme courante : constantes posées. */
export function construireMoteurPublic(sortie: string): string {
  executer(["bun", "build", "--compile", join(RACINE, "scripts/ms.ts"), "--outfile", sortie, ...constantesPubliques()]);
  return sortie;
}

if (import.meta.main) {
  const [quoi, sortie] = process.argv.slice(2);
  if (quoi !== "moteur" || !sortie) { console.error("usage : bun scripts/construire-public.ts moteur <sortie>"); process.exit(2); }
  console.log(`moteur public : ${construireMoteurPublic(sortie)}`);
}
