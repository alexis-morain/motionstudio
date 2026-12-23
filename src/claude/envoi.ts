// Envoi d'un appel payé et lecture de toute sa réponse. Une connexion coupée APRÈS l'envoi n'est pas une panne ordinaire : le
// fournisseur a pu travailler et facturer. L'erreur le dit (`perdue`), le plafond du film compte alors l'appel au plus cher.
// Une connexion jamais ouverte (hors ligne, refus, nom inconnu) ne coûte rien et passe telle quelle. Une page ne donne pas la
// cause d'un « Failed to fetch » : il y est tenu pour une connexion jamais ouverte.
import { ErreurClaude } from "./types";

const COUPEE = /ECONNRESET|ETIMEDOUT|EPIPE|ConnectionClosed|UND_ERR_SOCKET|TimeoutError|Zlib/;
const estCoupee = (e: unknown) => {
  const x = e as { code?: unknown; name?: unknown; message?: unknown; cause?: { code?: unknown } } | null;
  return COUPEE.test(`${x?.code ?? ""} ${x?.name ?? ""} ${x?.cause?.code ?? ""}`) || /closed unexpectedly/i.test(String(x?.message ?? ""));
};
const perdue = (nom: string, e: unknown) =>
  new ErreurClaude(`connexion avec ${nom} coupée avant la fin de la réponse (${String((e as Error)?.message ?? e)})`, { code: "api", perdue: true });

export async function envoyer(f: typeof fetch, url: string, init: RequestInit, nom: string): Promise<{ r: Response; brut: string }> {
  let r: Response;
  try { r = await f(url, init); } catch (e) { throw estCoupee(e) ? perdue(nom, e) : e; }
  try { return { r, brut: await r.text() }; } catch (e) { throw r.ok ? perdue(nom, e) : e; }
}
