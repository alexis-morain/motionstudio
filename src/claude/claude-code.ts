// Le binaire Claude Code : où il est, est-il connecté, ouvrir sa connexion. Partagé par le moteur (Bun), `ms verifier` et
// le processus principal de l'app (Node) : ni Bun, ni chemin figé ici, et le SDK n'est jamais importé.
// Conditions d'Anthropic : binaire publié par Anthropic, lancé tel quel ; c'est lui qui ouvre la page de connexion et garde
// les identifiants. De `claude auth status` on ne garde que loggedIn, authMethod et subscriptionType : l'adresse et
// l'organisation, présentes dans la même réponse, ne sortent jamais de lireEtatConnexion.
import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

// Version de Claude Code livrée avec le SDK (package.json : 0.3.357) ; celle que l'app télécharge (installer.ts).
export const VERSION_CLAUDE_CODE = "2.1.357";

// Nos propres secrets ne partent jamais vers Claude Code ; le reste de l'environnement (sa clé, son dossier de
// configuration) reste tel quel : on ne touche pas à la façon dont l'utilisateur se connecte.
// MS_BUREAU_JETON : jeton du pont de rendu de l'app de bureau (lot 0.3), qui ouvre des fenêtres de l'app.
const NOS_SECRETS = ["MS_WORKER_JETON", "MS_BUREAU_JETON"];
export const envSansSecrets = (env: Env): Env =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !NOS_SECRETS.includes(k) && !k.startsWith("MS_CLE_")));

export type SourceBinaire = "MS_CLAUDE_BIN" | "sdk" | "app" | "path";
export type BinaireClaude = { chemin: string; source: SourceBinaire };
type Machine = { plateforme?: string; arch?: string; executable?: (f: string) => boolean };

const executableReel = (f: string) => {
  try { accessSync(f, constants.X_OK); return statSync(f).isFile(); } catch { return false; }
};
const nomBinaire = (plateforme: string) => (plateforme === "win32" ? "claude.exe" : "claude");

/** Où l'app range le Claude Code qu'elle télécharge : son dossier de travail (données de l'utilisateur), une version par dossier. */
export const dossierClaudeCode = (travail: string) => join(travail, "claude-code");
export const cheminClaudeTelecharge = (travail: string, plateforme: string = process.platform) =>
  join(dossierClaudeCode(travail), VERSION_CLAUDE_CODE, nomBinaire(plateforme));

function dansLePath(env: Env, plateforme: string, executable: (f: string) => boolean): string | null {
  const windows = plateforme === "win32";
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "";
  for (const d of path.split(windows ? ";" : ":").filter(Boolean)) {
    if (executable(join(d, nomBinaire(plateforme)))) return join(d, nomBinaire(plateforme));
    // Installé par npm sous Windows : le PATH n'a qu'un claude.cmd, que l'on ne peut pas lancer sans shell ; le vrai
    // programme est dans le paquet, à côté.
    const npm = join(d, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");
    if (windows && executable(npm)) return npm;
  }
  return null;
}

/**
 * Binaire à lancer, dans l'ordre : MS_CLAUDE_BIN, paquet du SDK (moteur lancé depuis les sources), binaire téléchargé par
 * l'app (MS_TRAVAIL), `claude` du PATH. MS_CLAUDE_BIN posé sur un fichier absent ne retombe sur rien : c'est un choix.
 */
export function trouverClaudeCode(env: Env, racine: string, m: Machine = {}): BinaireClaude | null {
  const plateforme = m.plateforme ?? process.platform;
  const arch = m.arch ?? process.arch;
  const executable = m.executable ?? executableReel;
  if (env.MS_CLAUDE_BIN) return executable(env.MS_CLAUDE_BIN) ? { chemin: env.MS_CLAUDE_BIN, source: "MS_CLAUDE_BIN" } : null;
  const paquet = join(racine, "node_modules", "@anthropic-ai", `claude-agent-sdk-${plateforme}-${arch}`, nomBinaire(plateforme));
  if (executable(paquet)) return { chemin: paquet, source: "sdk" };
  if (env.MS_TRAVAIL) {
    const telecharge = cheminClaudeTelecharge(env.MS_TRAVAIL, plateforme);
    if (executable(telecharge)) return { chemin: telecharge, source: "app" };
  }
  const path = dansLePath(env, plateforme, executable);
  return path ? { chemin: path, source: "path" } : null;
}

/** Commande à taper pour se connecter : `claude` s'il est dans le PATH, sinon le chemin du binaire. */
export const commandeConnexion = (b: BinaireClaude) => `${b.source === "path" ? "claude" : `"${b.chemin}"`} auth login`;

/** connecte : null quand l'état n'a pas pu être lu (binaire trop ancien, qui ne répond pas). */
export type EtatConnexion = { connecte: boolean | null; methode?: string; abonnement?: string };

export function lireEtatConnexion(stdout: string): EtatConnexion {
  try {
    const s = JSON.parse(stdout) as { loggedIn?: unknown; authMethod?: unknown; subscriptionType?: unknown };
    if (typeof s.loggedIn !== "boolean") return { connecte: null };
    return {
      connecte: s.loggedIn,
      ...(s.loggedIn && typeof s.authMethod === "string" ? { methode: s.authMethod } : {}),
      ...(s.loggedIn && typeof s.subscriptionType === "string" ? { abonnement: s.subscriptionType } : {}),
    };
  } catch { return { connecte: null }; }
}

export function etatConnexion(binaire: string, env: Env, delai = 15_000): Promise<EtatConnexion> {
  return new Promise((r) => {
    const p = spawn(binaire, ["auth", "status"], { env: envSansSecrets(env) as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "ignore"], timeout: delai, killSignal: "SIGKILL", windowsHide: true });
    let sortie = "";
    p.stdout.on("data", (d: Buffer) => { sortie += d.toString(); });
    p.on("error", () => r({ connecte: null }));
    p.on("close", () => r(lireEtatConnexion(sortie)));
  });
}

export type MethodeConnexion = "abonnement" | "console";
/**
 * `claude auth login` du binaire, qui ouvre lui-même la page d'Anthropic dans le navigateur. Sa sortie n'est pas
 * lue ; son entrée reste ouverte et vide, pour qu'il ne la croie pas fermée. Rend true si la commande s'est bien finie ;
 * `signal` l'annule.
 */
export function connecterClaudeCode(binaire: string, methode: MethodeConnexion, env: Env, o: { signal?: AbortSignal; delai?: number } = {}): Promise<boolean> {
  return new Promise((r) => {
    const p = spawn(binaire, ["auth", "login", methode === "console" ? "--console" : "--claudeai"],
      { env: envSansSecrets(env) as NodeJS.ProcessEnv, stdio: ["pipe", "ignore", "ignore"], timeout: o.delai ?? 10 * 60_000, windowsHide: true, ...(o.signal ? { signal: o.signal } : {}) });
    p.on("error", () => r(false));
    p.on("close", (code) => r(code === 0));
  });
}
