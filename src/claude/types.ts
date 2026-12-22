// Interface Claude du moteur (lot 0.1 de l'app publique). Le moteur ne construit plus d'appel lui-même : il donne une
// route (l'action : storyboard, retouche, scène libre…) et ses données structurées ; la branche choisie décide du reste.
//   local       claude -p sur le Mac d'Alexis (comportement d'avant, par défaut)
//   worker      service Cloudflare en mode crédits : le prompt est construit côté serveur, rien ne descend dans l'app
//   cle         clé API personnelle du client, API Messages d'Anthropic appelée depuis sa machine
//   mcp         le Claude du client pilote le moteur par MCP : le moteur n'appelle jamais Claude lui-même
//   cli-client  Claude Code installé et connecté par le client, facturé à lui (activé en v1, conditions dans local.ts)
import type { DonneesRoutes, Route } from "../prompts";

export type Branche = "local" | "worker" | "cle" | "mcp" | "cli-client";
export const BRANCHES: readonly Branche[] = ["local", "worker", "cle", "mcp", "cli-client"];
export type ModeleCourt = "sonnet" | "opus";

export type Jetons = { entree: number; sortie: number; cacheLecture?: number; cacheEcriture?: number };
export type ReponseClaude = {
  texte: string;
  modele: string; // identifiant complet (claude-sonnet-5-5), ou « client » quand le Claude du client répond
  jetons: Jetons;
  cout: number; // en USD ; prix API calculé, ou total_cost_usd annoncé par claude -p
  fournisseur: string;
  credits?: { debites: number; solde: number }; // branche Worker
};
export type OptionsAppel = { modele?: ModeleCourt; idempotence?: string };

export interface Claude {
  readonly branche: Branche | "fonction" | "fournie";
  appeler<R extends Route>(route: R, donnees: DonneesRoutes[R], options?: OptionsAppel): Promise<ReponseClaude>;
}

// definitive : inutile de réessayer (quota, plafond, crédits, session, branche éteinte) ; les boucles d'essais s'arrêtent.
export class ErreurClaude extends Error {
  readonly definitive: boolean;
  readonly code: string;
  constructor(message: string, options: { definitive?: boolean; code?: string } = {}) {
    super(message);
    this.definitive = options.definitive ?? false;
    this.code = options.code ?? "erreur";
  }
  // Compatibilité avec la boucle des scènes libres (lot 1.3), qui s'arrête sur `quota`.
  get quota(): boolean { return this.definitive; }
}

export const estDefinitive = (e: unknown): boolean => e instanceof ErreurClaude && e.definitive;
