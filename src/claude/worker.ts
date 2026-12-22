// Branche « Worker » (mode crédits) du moteur : le moteur envoie au service Cloudflare la route et ses données
// structurées, jamais un prompt ; le service construit le prompt (src/prompts, même module), fixe modèle et plafond de
// jetons, appelle Anthropic avec la clé de l'organisation et débite les crédits du compte. Session : jeton obtenu par
// le lien de connexion (MS_WORKER_JETON), adresse du service dans MS_WORKER_URL (wrangler dev : http://127.0.0.1:8787).
// Le client lui-même (sans disque) est dans worker-commun.ts, partagé avec le studio web (lot W7).
import { imagesJointes } from "./images";
import { ErreurClaude, type Claude } from "./types";
import { creerClaudeWorker } from "./worker-commun";

export function claudeWorker(options: { url?: string; jeton?: string; fetch?: typeof fetch } = {}): Claude {
  return {
    branche: "worker",
    async appeler(route, donnees, o) {
      const url = options.url ?? process.env.MS_WORKER_URL ?? "http://127.0.0.1:8787";
      const jeton = options.jeton ?? process.env.MS_WORKER_JETON ?? "";
      if (!jeton) throw new ErreurClaude("pas connecté à un service : le régler dans Réglages › Service (MS_WORKER_JETON)", { definitive: true, code: "session" });
      return creerClaudeWorker({ url, jeton, fetch: options.fetch, images: imagesJointes }).appeler(route, donnees, o);
    },
  };
}
