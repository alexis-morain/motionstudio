// `ms connecter chatgpt`, `ms deconnecter chatgpt` et la liste des modèles du compte (lot F7).
import { spawn } from "node:child_process";
import { listerModeles, LIEN_USAGE } from "./chatgpt-commun";
import { accueilVu, connecter, deconnecter, jetonActuel } from "./chatgpt-flux";
import { dossierChatgpt, stockageFichier } from "./chatgpt-fichier";
import { ErreurClaude } from "./types";

type Env = Record<string, string | undefined>;
export type OptionsCli = { fetch?: typeof fetch; ouvrir?: (url: string) => void | Promise<void>; ecrire?: (m: string) => void; nouveau?: boolean; port?: number; delaiMs?: number };

/** Ouvre le navigateur du système (jamais un navigateur embarqué). L'adresse ne passe pas par un shell. */
export function ouvrirNavigateurSysteme(url: string): void {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  spawn(cmd as string, args as string[], { stdio: "ignore", detached: true }).unref();
}

export async function cmdConnecter(env: Env, o: OptionsCli = {}): Promise<number> {
  const ecrire = o.ecrire ?? console.log;
  const stockage = stockageFichier(dossierChatgpt(env));
  try {
    ecrire("Ouverture du navigateur pour te connecter à ChatGPT… (si rien ne s'ouvre, copie l'adresse qui s'affiche)");
    const { compte, premiere } = await connecter({
      stockage, fetch: o.fetch, nouveau: o.nouveau, port: o.port, delaiMs: o.delaiMs,
      ouvrir: async (url) => {
        // L'adresse porte state et nonce de cette tentative, pas de jeton ; l'id_token_hint, s'il y en a un, est coupé.
        ecrire(url.replace(/([?&]id_token_hint=)[^&]+/, "$1…"));
        await (o.ouvrir ?? ouvrirNavigateurSysteme)(url);
      },
    });
    ecrire(`Connecté à ChatGPT${compte.email ? ` : ${compte.email}` : ""}.`);
    if (premiere) { ecrire(`Abonnement ChatGPT utilisé ; gérer l'usage : ${LIEN_USAGE}`); await accueilVu(stockage); }
    ecrire("Pour s'en servir : MS_CLAUDE=chatgpt (modèles du compte : bun scripts/ms.ts modeles).");
    return 0;
  } catch (e) { ecrire(`échec : ${e instanceof Error ? e.message : String(e)}`); return 1; }
}

export async function cmdDeconnecter(env: Env, o: OptionsCli = {}): Promise<number> {
  const ecrire = o.ecrire ?? console.log;
  try {
    const r = await deconnecter({ stockage: stockageFichier(dossierChatgpt(env)), fetch: o.fetch, attente: 0 });
    if (!r.avaitCompte) { ecrire("Aucun compte ChatGPT connecté."); return 0; }
    ecrire(r.revoque ? "Déconnecté de ChatGPT : session révoquée, jetons effacés." : "Jetons effacés de cet ordinateur, mais la révocation n'a pas pu être confirmée : déconnecte MotionStudio dans les réglages de ChatGPT (chatgpt.com/settings/usage).");
    return 0;
  } catch (e) { ecrire(`échec : ${e instanceof Error ? e.message : String(e)}`); return 1; }
}

/** Lignes des modèles du compte connecté pour `ms modeles` ; vide si personne n'est connecté. */
export async function modelesDuCompte(env: Env, o: { fetch?: typeof fetch } = {}): Promise<string[]> {
  const stockage = stockageFichier(dossierChatgpt(env));
  const c = await stockage.actif();
  if (!c?.jetons) return ["  chatgpt    Abonnement ChatGPT       pas connecté (bun scripts/ms.ts connecter chatgpt)"];
  try {
    const liste = await listerModeles(await jetonActuel(stockage, { fetch: o.fetch }), o.fetch);
    return [`  chatgpt    Abonnement ChatGPT       connecté${c.email ? ` (${c.email})` : ""}`, ...(liste.length ? liste.map((m) => `    ${m.slug}${m.display_name !== m.slug ? ` (${m.display_name})` : ""}`) : ["    aucun modèle listé pour ce compte"]) ];
  } catch (e) { return [`  chatgpt    Abonnement ChatGPT       connecté, mais la liste des modèles a échoué : ${e instanceof ErreurClaude ? e.message : String(e)}`]; }
}
