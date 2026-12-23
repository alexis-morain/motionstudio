// Branche « clé personnelle » du moteur : le client a collé sa propre clé API Anthropic. Le prompt est construit sur sa
// machine (il est à lui de toute façon), les images sont jointes au message, le coût est calculé au prix API
// (prix.json). La clé ne part jamais vers le service. Elle vient de MS_CLE_ANTHROPIC (pas ANTHROPIC_API_KEY, que
// Claude Code lirait) ; l'app Electron la tient dans le trousseau du système (lot 0.3). Le client sans disque, partagé
// avec le studio web (lot W7), est dans cle-commun.ts.
import { creerClaudeCle } from "./cle-commun";
import { imagesJointes } from "./images";
import { ErreurClaude, type Claude } from "./types";

export function claudeCle(options: { cle?: string; illisible?: boolean; fetch?: typeof fetch } = {}): Claude {
  return {
    branche: "cle",
    prevoir: creerClaudeCle({ cle: null }).prevoir,
    async appeler(route, donnees, o) {
      const cle = options.cle ?? process.env.MS_CLE_ANTHROPIC ?? "";
      // App de bureau : clé enregistrée mais illisible après une reconstruction de l'app (MS_CLE_ILLISIBLE, lot 0.3).
      if (!cle && (options.illisible ?? !!process.env.MS_CLE_ILLISIBLE)) throw new ErreurClaude("clé API Anthropic illisible depuis la mise à jour de l'app : la ressaisir dans MotionStudio > Réglages", { definitive: true, code: "cle-absente" });
      return creerClaudeCle({
        cle, fetch: options.fetch, images: imagesJointes,
        manque: "aucune clé API Anthropic : la mettre dans MS_CLE_ANTHROPIC (ou dans les réglages de l'app)",
      }).appeler(route, donnees, o);
    },
  };
}
