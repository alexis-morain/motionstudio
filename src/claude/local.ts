// Branches « local » (moteur lancé depuis les sources, par défaut) et « cli-client » (l'app : le Claude Code de
// l'utilisateur) : la même voie, le Claude Agent SDK (sdk.ts). Les images sont lues par l'outil Read, seul outil permis, et
// seulement quand la route en montre. Le coût noté est celui qu'annonce Claude Code (prix API de l'appel, indicatif sur un
// abonnement).
// La branche « cli-client » a été activée en v1 (Alexis, 8/12) dans les conditions publiées par Anthropic (Commercial Terms,
// « Legal and compliance » de Claude Code, relues le 23/12 ; réponse du support du 8/12) :
//   1. binaire claude publié par Anthropic, non modifié, connecté par l'utilisateur ; aucun mode de connexion retiré ;
//   2. l'utilisateur s'authentifie lui-même et son usage lui est facturé : rien n'est payé, revendu ni compté en crédits ;
//   3. aucun identifiant ni jeton claude.ai lu, stocké ou transmis ; rien de ces appels ne passe par le service ;
//   4. pas de requêtes pour le compte d'autres utilisateurs à travers son forfait.
// Mention permise : « Fonctionne avec Claude Code », en texte, sans nom ni logo Anthropic dans le nom du produit.
import { construirePrompt, imagesDe } from "../prompts";
import { modeleClaudeCode } from "./niveaux";
import { modeleDeLaRoute } from "./routes";
import { appelerSdk, type OptionsSdk } from "./sdk";
import type { Claude } from "./types";

export const MENTION_CLAUDE_CODE = "Fonctionne avec Claude Code";
/** Fournisseur noté dans couts.json ; les films d'avant le 23/12 portent « claude -p (Max) ». */
export const FOURNISSEUR_LOCAL = "Claude Code (abonnement)";

function parClaudeCode(branche: "local" | "cli-client", fournisseur: string, options: OptionsSdk): Claude {
  return {
    branche,
    async appeler(route, donnees, o = {}) {
      const modele = modeleClaudeCode(modeleDeLaRoute(route, o.modele));
      const prompt = construirePrompt(route, donnees, "lecture");
      return { ...await appelerSdk({ prompt, modele, images: imagesDe(route, donnees) }, options), fournisseur };
    },
  };
}

export const claudeLocal = (options: OptionsSdk = {}): Claude => parClaudeCode("local", FOURNISSEUR_LOCAL, options);
export const claudeCliClient = (options: OptionsSdk = {}): Claude => parClaudeCode("cli-client", "Claude Code de l'utilisateur (facturé à l'utilisateur)", options);
