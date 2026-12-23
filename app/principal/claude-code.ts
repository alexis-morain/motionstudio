// Claude Code vu de l'app : son état (absent, à connecter, prêt), son installation et sa connexion. Sans Electron, pour les
// tests. L'app ne voit que l'état : la connexion se fait entre le binaire d'Anthropic et le navigateur de l'utilisateur.
import { connecterClaudeCode, etatConnexion, trouverClaudeCode, type MethodeConnexion } from "../../src/claude/claude-code";

type Env = Record<string, string | undefined>;
export type EtatClaudeCode = { etat: "absent" | "a-connecter" | "pret"; abonnement?: string; illisible?: boolean };

export function claudeCodeApp(o: {
  env: () => Env; racine: () => string;
  /** Installe le binaire (moteur : `ms installer claude`) ; rend le code de sortie. */
  installer: () => Promise<number>;
  /** Le binaire ou sa connexion a changé : le studio doit le voir. */
  change: () => Promise<void>;
}) {
  const trouver = () => trouverClaudeCode(o.env(), o.racine());
  let installation: Promise<void> | null = null;
  let connexion: AbortController | null = null;

  async function etat(): Promise<EtatClaudeCode> {
    const b = trouver();
    if (!b) return { etat: "absent" };
    // Juste après l'installation, macOS contrôle le binaire à son premier lancement : 5 à 7 s mesurées.
    const c = await etatConnexion(b.chemin, o.env(), 30_000);
    if (c.connecte === false) return { etat: "a-connecter" };
    return { etat: "pret", ...(c.abonnement ? { abonnement: c.abonnement } : {}), ...(c.connecte === null ? { illisible: true } : {}) };
  }
  return {
    present: () => trouver() !== null,
    etat,
    /** Seulement si aucun Claude Code n'est trouvé ; deux clics, une seule installation. */
    async installer(): Promise<EtatClaudeCode> {
      if (!trouver()) {
        installation ??= (async () => {
          if (await o.installer() !== 0 || !trouver()) throw new Error("installation de Claude Code impossible (connexion coupée, disque plein ?) : réessaie, ou ouvre les journaux");
          await o.change();
        })().finally(() => { installation = null; });
        await installation;
      }
      return etat();
    },
    async connecter(methode: unknown): Promise<EtatClaudeCode> {
      if (methode !== "abonnement" && methode !== "console") throw new Error("connexion inconnue");
      const b = trouver();
      if (!b) throw new Error("Claude Code n'est pas installé");
      connexion?.abort();
      const celleCi = connexion = new AbortController();
      const ok = await connecterClaudeCode(b.chemin, methode satisfies MethodeConnexion, o.env(), { signal: celleCi.signal });
      if (connexion === celleCi) connexion = null;
      if (celleCi.signal.aborted) throw new Error("connexion annulée");
      const e = await etat();
      if (!ok || e.etat !== "pret") throw new Error("la connexion n'a pas abouti : réessaie");
      await o.change();
      return e;
    },
    /** Aussi à la fermeture de l'app : la commande de connexion ne lui survit pas. */
    annuler() { connexion?.abort(); },
  };
}
