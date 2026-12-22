// Branche « locale » : claude -p sur la machine, le comportement du moteur avant l'app publique. Le prompt part sur stdin,
// les images sont lues par l'outil Read (seul outil permis, et seulement quand la route montre des images). Le coût
// noté est le total_cost_usd annoncé par claude -p (prix API de l'appel, notionnel sur un abonnement).
// Sert aussi à la branche « cli-client » (CLI installée chez le client), activée en v1 (Alexis, 8/12) dans les conditions
// publiées par Anthropic (Commercial Terms, « Legal and compliance » de Claude Code ; réponse du support du 8/12) :
//   1. binaire claude non modifié, installé et connecté par l'utilisateur ; aucun mode de connexion retiré ni restreint ;
//   2. l'utilisateur s'authentifie lui-même et son usage lui est facturé : rien n'est payé, revendu ni compté en crédits ;
//   3. aucun identifiant ni jeton claude.ai lu, stocké ou transmis ; rien de ces appels ne passe par le service ;
//   4. pas de requêtes pour le compte d'autres utilisateurs à travers son forfait.
// Mention permise : « Fonctionne avec Claude Code », en texte, sans nom ni logo Anthropic dans le nom du produit.
import { construirePrompt, imagesDe } from "../prompts";
import { modeleDeLaRoute } from "./routes";
import { ErreurClaude, type Claude, type Jetons, type ReponseClaude } from "./types";

export type Executer = (args: string[], stdin: string, env?: Record<string, string | undefined>) => Promise<{ code: number; stdout: string; stderr: string }>;

const executerBun: Executer = async (args, stdin, env) => {
  const p = Bun.spawn(args, { stdin: new Blob([stdin]), stdout: "pipe", stderr: "pipe", ...(env ? { env } : {}) });
  const [stdout, stderr, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, stdout, stderr };
};

type Usage = { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number; costUSD?: number };
type Sortie = {
  is_error?: boolean; result?: unknown; total_cost_usd?: number; api_error?: string;
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  modelUsage?: Record<string, Usage>;
};

/** Lit la sortie JSON de claude -p : texte, coût annoncé, jetons (tous modèles confondus) et modèle principal. */
export function analyserSortieClaudeP(stdout: string, stderr: string, code: number): Omit<ReponseClaude, "fournisseur"> {
  // En erreur, claude -p écrit souvent la raison sur stdout (JSON), pas sur stderr : quota atteint, par exemple.
  let s: Sortie | null = null;
  try { s = JSON.parse(stdout); } catch { /* sortie illisible */ }
  if (code !== 0 || !s || s.is_error) {
    const raison = String(s?.result ?? "") || stderr.slice(0, 400) || `code ${code}`;
    const quota = s?.api_error === "usage_limit_reached";
    throw new ErreurClaude(`claude -p a échoué : ${raison}`, { definitive: quota, code: quota ? "quota" : "claude-p" });
  }
  const parModele = Object.entries(s.modelUsage ?? {});
  let jetons: Jetons;
  if (parModele.length) {
    const somme = (k: keyof Usage) => parModele.reduce((t, [, u]) => t + Number(u[k] ?? 0), 0);
    jetons = { entree: somme("inputTokens"), sortie: somme("outputTokens"), cacheLecture: somme("cacheReadInputTokens"), cacheEcriture: somme("cacheCreationInputTokens") };
  } else {
    const u = s.usage ?? {};
    jetons = { entree: u.input_tokens ?? 0, sortie: u.output_tokens ?? 0, cacheLecture: u.cache_read_input_tokens ?? 0, cacheEcriture: u.cache_creation_input_tokens ?? 0 };
  }
  const principal = parModele.sort((a, b) => Number(b[1].costUSD ?? 0) - Number(a[1].costUSD ?? 0))[0]?.[0] ?? "inconnu";
  return { texte: String(s.result), cout: Number(s.total_cost_usd ?? 0), jetons, modele: principal };
}

export function claudeLocal(options: { executer?: Executer; fournisseur?: string; branche?: "local" | "cli-client" } = {}): Claude {
  const executer = options.executer ?? executerBun;
  return {
    branche: options.branche ?? "local",
    async appeler(route, donnees, o = {}) {
      const modele = modeleDeLaRoute(route, o.modele);
      const prompt = construirePrompt(route, donnees, "lecture");
      const outils = imagesDe(route, donnees).length ? ["--allowedTools", "Read"] : [];
      const r = await executer(["claude", "-p", "--model", modele, "--output-format", "json", ...outils], prompt);
      return { ...analyserSortieClaudeP(r.stdout, r.stderr, r.code), fournisseur: options.fournisseur ?? "claude -p (Max)" };
    },
  };
}

export const MENTION_CLAUDE_CODE = "Fonctionne avec Claude Code";
// Nos propres secrets ne partent jamais vers la CLI de l'utilisateur ; le reste de son environnement (sa clé, son dossier
// de configuration) reste tel quel : on ne touche pas à sa façon de se connecter.
// MS_BUREAU_JETON : jeton du pont de rendu de l'app de bureau (lot 0.3), qui ouvre des fenêtres de l'app.
const NOS_SECRETS = ["MS_CLE_ANTHROPIC", "MS_WORKER_JETON", "MS_BUREAU_JETON"];

/** Branche « cli-client » : le Claude Code de l'utilisateur, tel qu'il l'a installé et connecté. */
export function claudeCliClient(options: { executer?: Executer; env?: Record<string, string | undefined> } = {}): Claude {
  const executer = options.executer ?? executerBun;
  const env = Object.fromEntries(Object.entries(options.env ?? process.env).filter(([k]) => !NOS_SECRETS.includes(k)));
  const interne = claudeLocal({ branche: "cli-client", fournisseur: "Claude Code de l'utilisateur (facturé à l'utilisateur)", executer: (args, stdin) => executer(args, stdin, env) });
  return {
    branche: "cli-client",
    async appeler(route, donnees, o) {
      try {
        return await interne.appeler(route, donnees, o);
      } catch (e) {
        const m = String((e as Error)?.message ?? e);
        if ((e as { code?: string })?.code === "ENOENT" || /ENOENT|not found/i.test(m) && !(e instanceof ErreurClaude)) {
          throw new ErreurClaude("Claude Code n'est pas installé sur cet ordinateur : l'installer (claude.com/claude-code), s'y connecter, puis relancer", { definitive: true, code: "claude-absent" });
        }
        if (/log ?in|invalid api key|not logged|authenticat/i.test(m)) {
          throw new ErreurClaude("Claude Code n'est pas connecté : ouvrir un terminal, lancer « claude », puis /login, et relancer", { definitive: true, code: "claude-connexion" });
        }
        throw e;
      }
    },
  };
}
