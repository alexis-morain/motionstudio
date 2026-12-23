// Fournisseurs du studio web (lot F3) : lesquels une page peut appeler, le réglage gardé (pas un secret : fournisseur,
// adresse d'un serveur local, modèles), la liste des modèles que le fournisseur donne. Pur sauf `fetch`, injectable.
import { CATALOGUE, fournisseurDe, origineAutorisee, type Fournisseur } from "../claude/fournisseurs";

/** Fournisseurs appelables depuis une page (CORS vérifié) : ni « compatible » (adresse libre), ni l'abonnement ChatGPT (jamais dans le navigateur). */
export const fournisseursWeb = (): Fournisseur[] => CATALOGUE.filter((f) => f.navigateur);
/** Fournisseurs à renvoyer vers l'app de bureau. */
export const fournisseursAppSeulement = (): Fournisseur[] => CATALOGUE.filter((f) => !f.navigateur);

export type ReglageWeb = { id: string; url?: string; standard?: string; fort?: string };
export const CLE_REGLAGE = "ms-fournisseur";

const modele = (x: unknown) => (typeof x === "string" && x.trim() && x.trim().length <= 160 && !/\s/.test(x.trim()) ? x.trim() : undefined);

/** Réglage relu du stockage : un fournisseur appelable d'une page, une adresse permise, des modèles d'une ligne ; sinon Anthropic. */
export function lireReglageWeb(brut: unknown): ReglageWeb {
  const b = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const f = typeof b.id === "string" ? fournisseurDe(b.id) : undefined;
  if (!f || !f.navigateur) return { id: "anthropic" };
  const url = f.local && typeof b.url === "string" && b.url.trim() && origineAutorisee(f, `${b.url.trim().replace(/\/$/, "")}/chat/completions`) ? b.url.trim().replace(/\/$/, "") : undefined;
  const standard = modele(b.standard), fort = modele(b.fort);
  return { id: f.id, ...(url ? { url } : {}), ...(standard ? { standard } : {}), ...(fort ? { fort } : {}) };
}

/** Adresse de l'API du fournisseur : celle du catalogue, ou celle d'un serveur local choisi. */
export const urlDe = (f: Fournisseur, r: ReglageWeb): string => (f.local && r.url ? r.url : f.urlBase ?? "");
/** L'origine à laquelle la clé est liée dans le coffre. */
export const origineDe = (f: Fournisseur, r: ReglageWeb): string => { try { return new URL(urlDe(f, r)).origin; } catch { return ""; } };

/**
 * Modèles que le fournisseur annonce (`GET <adresse>/models`, forme OpenAI : data[].id), triés. Liste vide si le
 * fournisseur n'en donne pas, ou si l'appel échoue : l'écran passe alors à la saisie libre.
 */
export async function modelesDuFournisseur(f: Fournisseur, r: ReglageWeb, cle: string | null, fetchFn: typeof fetch = fetch): Promise<string[]> {
  if (f.protocole !== "openai") return [];
  const base = urlDe(f, r).replace(/\/$/, "");
  if (!base || !origineAutorisee(f, `${base}/models`, f.urlBase ? undefined : base)) return [];
  try {
    const rep = await fetchFn(`${base}/models`, { headers: cle ? { authorization: `Bearer ${cle}` } : {} });
    if (!rep.ok) return [];
    const j = await rep.json() as { data?: { id?: unknown }[]; models?: { name?: unknown; id?: unknown }[] };
    const ids = (j.data ?? j.models ?? []).map((m) => (m as { id?: unknown; name?: unknown }).id ?? (m as { name?: unknown }).name).filter((x): x is string => typeof x === "string" && !!x);
    return [...new Set(ids.map((i) => i.replace(/^models\//, "")))].sort().slice(0, 500);
  } catch { return []; }
}
