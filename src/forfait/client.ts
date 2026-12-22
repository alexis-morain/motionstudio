// Lecture du forfait auprès du service (lot 1.3) : GET /v1/forfait avec la session. Navigateur (studio web) et Bun
// (`ms forfait`, l'app). La réponse n'est pas crue sur parole : seul le jeton compte, vérifié par decisionForfait.
import type { Limites } from "./limites";
import { enTetesAppareil, type CleAppareil } from "./appareil";
import { messageService } from "../i18n/erreurs-service";

export type ReponseForfait = { forfait: string; nom?: string; jusqua?: string | null; limites: Limites; jeton: string; expire: string; clePublique?: string };

// `appareil` : la clé de cette installation ; le Worker l'enregistre (preuve de possession) et la met dans le jeton.
export async function lireForfaitDuService(service: string, session: string, appareil: CleAppareil, f: typeof fetch = fetch): Promise<ReponseForfait> {
  const r = await f(`${service.replace(/\/$/, "")}/v1/forfait`, { headers: { authorization: `Bearer ${session}`, ...(await enTetesAppareil(appareil)) } });
  const corps = await r.json().catch(() => null) as (ReponseForfait & { erreur?: { message?: string } }) | null;
  if (!r.ok || !corps || typeof corps.jeton !== "string") throw new Error(`forfait illisible auprès du service (${r.status}) : ${r.ok ? "réponse inattendue" : messageService(corps, r.status, "réponse inattendue")}`);
  return corps;
}
