// Niveaux du moteur (standard, fort) et noms du service facultatif (sonnet, opus) : traduction à la frontière, le
// protocole du service déployé ne change pas.
import type { Niveau } from "./types";

const VERS_SERVICE: Record<Niveau, string> = { standard: "sonnet", fort: "opus" };
const DEPUIS_SERVICE: Record<string, Niveau> = { sonnet: "standard", opus: "fort" };

/** Nom d'un niveau sur le protocole du service. */
export const niveauPourService = (n: Niveau): string => VERS_SERVICE[n];
/** Niveau d'un nom reçu par le service ; une valeur inconnue reste telle quelle (refusée ensuite par la route). */
export const niveauDuService = (m: string | undefined): string | undefined => (m === undefined ? undefined : DEPUIS_SERVICE[m] ?? m);
// Alias de Claude Code (sonnet, opus), les mêmes noms.
export const modeleClaudeCode = niveauPourService;
