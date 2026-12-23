// Interface Claude du moteur (lot 0.1 de l'app publique). Le moteur ne construit plus d'appel lui-même : il donne une
// route (l'action : storyboard, retouche, scène libre…) et ses données structurées ; la branche choisie décide du reste.
//   local       Claude Code de cette machine, par le Claude Agent SDK (par défaut)
//   worker      service Cloudflare en mode crédits : le prompt est construit côté serveur, rien ne descend dans l'app
//   cle         clé API personnelle du client, API Messages d'Anthropic appelée depuis sa machine
//   mcp         le Claude du client pilote le moteur par MCP : le moteur n'appelle jamais Claude lui-même
//   cli-client  Claude Code connecté par le client, facturé à lui : même voie que local (conditions dans local.ts)
//   chatgpt     l'abonnement ChatGPT (Plus, Pro) de l'utilisateur, connexion officielle (chatgpt.ts)
//   fournisseur n'importe quel fournisseur du catalogue (OpenAI, OpenRouter, Gemini, Ollama…) par la clé de l'utilisateur
//               (fournisseur.ts, catalogue dans fournisseurs.ts) ; « cle » reste l'équivalent de fournisseur=anthropic
import type { DonneesRoutes, Route } from "../prompts";

export type Branche = "local" | "worker" | "cle" | "mcp" | "cli-client" | "fournisseur" | "chatgpt";
export const BRANCHES: readonly Branche[] = ["local", "worker", "cle", "mcp", "cli-client", "fournisseur", "chatgpt"];
// Niveau de modèle demandé par un appelant : le fournisseur choisit le modèle qui y répond (catalogue ou réglage de
// l'utilisateur). Anthropic : standard = Sonnet, fort = Opus. Le service facultatif garde « sonnet » et « opus » sur son
// protocole : traduction à la frontière (worker-commun.ts, niveaux.ts).
export type Niveau = "standard" | "fort";

export type Jetons = { entree: number; sortie: number; cacheLecture?: number; cacheEcriture?: number };
export type ReponseClaude = {
  texte: string;
  modele: string; // identifiant complet (claude-sonnet-5-5), ou « client » quand le Claude du client répond
  jetons: Jetons;
  cout: number; // en USD ; prix API calculé, ou total_cost_usd annoncé par Claude Code
  coutConnu?: boolean; // false : le coût n'est pas connu (pas de prix pour ce modèle), cout vaut 0 sans dire que c'est gratuit
  fournisseur: string;
  credits?: { debites: number; solde: number }; // branche Worker
  appelPaye?: string; // appel payé à l'appel : son identifiant (plafond.ts), recopié sur la ligne de couts.json
};
export type OptionsAppel = { modele?: Niveau; idempotence?: string };

// Verdict de verifierCapacites (capacites.ts) pour une route et le profil du modèle.
export type Capacite =
  // maxJetons : plafond de sortie à demander (ramené à la sortie max du modèle s'il le faut) ; avertissement : la route se tente
  // mais risque d'échouer avec ce modèle (écrit au journal, jamais un refus)
  | { statut: "ok"; maxJetons: number; avertissement?: string }
  | { statut: "sauter"; modele: string; raison: string } // la route est facultative pour ce modèle (relecture sans vision)
  | { statut: "refus"; erreur: ErreurClaude };

// Ce qu'un appel payé à l'appel va demander : le modèle et le coût au plus (sortie maximale demandée) pour une entrée donnée,
// null quand le prix du modèle n'est pas connu.
export type AppelPrevu = { modele: string; cout: (jetonsEntree: number) => number | null };

export interface Claude {
  readonly branche: Branche | "fonction" | "fournie";
  // Facultatif : ce que le modèle de la branche permet pour une route, avant tout appel (branche « fournisseur »).
  capacites?(route: Route, niveau?: Niveau): Promise<Capacite>;
  // Facultatif : le modèle réellement appelé pour une route, quand ce n'est pas Claude (« gemma4:e4b-it-qat (Ollama) ») ; null : c'est Claude.
  // Sert à nommer le bon modèle dans les journaux et les messages (designation.ts).
  designation?(route: Route, niveau?: Niveau): Promise<string | null>;
  // Présent seulement sur les branches payées à l'appel : c'est lui qui les soumet au plafond du film (plafond.ts).
  prevoir?(route: Route, niveau?: Niveau): Promise<AppelPrevu>;
  appeler<R extends Route>(route: R, donnees: DonneesRoutes[R], options?: OptionsAppel): Promise<ReponseClaude>;
}

export type Facture = Pick<ReponseClaude, "modele" | "jetons" | "cout" | "coutConnu" | "fournisseur">;

// definitive : inutile de réessayer (quota, plafond, crédits, session, branche éteinte) ; les boucles d'essais s'arrêtent.
export class ErreurClaude extends Error {
  readonly definitive: boolean;
  readonly code: string;
  // Réponse facturée mais inutilisable : ce qu'elle a coûté.
  readonly facture?: Facture;
  // Envoi parti mais réponse perdue (connexion coupée, corps illisible) : peut-être facturé, sans qu'on sache combien.
  readonly perdue: boolean;
  constructor(message: string, options: { definitive?: boolean; code?: string; facture?: Facture; perdue?: boolean } = {}) {
    super(message);
    this.definitive = options.definitive ?? false;
    this.code = options.code ?? "erreur";
    this.facture = options.facture;
    this.perdue = options.perdue ?? false;
  }
  // Compatibilité avec la boucle des scènes libres (lot 1.3), qui s'arrête sur `quota`.
  get quota(): boolean { return this.definitive; }
}

export const estDefinitive = (e: unknown): boolean => e instanceof ErreurClaude && e.definitive;
