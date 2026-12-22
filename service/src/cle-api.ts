// Défense en double (retour du checker, finitions W9) : une clé API Anthropic ne doit JAMAIS arriver au service. Le studio
// et l'app l'envoient directement à Anthropic ; le service a la sienne. Une requête vers /v1 qui porte `x-api-key`, ou une
// valeur « sk-ant-… » dans un en-tête quelconque, est refusée d'emblée, avant toute lecture du corps, pour qu'une clé
// collée par erreur dans un client ne soit jamais journalisée, relayée ni rejouée. Le même contrôle est dans le relais
// du studio (ui/web/worker/worker.ts) : si l'un saute, l'autre tient.
export const MESSAGE_CLE_API = "Une clé API ne doit jamais être envoyée au service MotionStudio : elle reste dans le navigateur ou dans l'app.";

/** Vrai quand les en-têtes portent une clé API (x-api-key, ou une valeur commençant une clé Anthropic). */
export function porteUneCleApi(entetes: Headers): boolean {
  if (entetes.has("x-api-key")) return true;
  for (const [, v] of entetes) if (/sk-ant-/i.test(v)) return true;
  return false;
}
