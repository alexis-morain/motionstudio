// Client Chat Completions (lot F1), fetch nu, sans SDK : OpenAI, OpenRouter, Groq, Mistral, Gemini (point compatible),
// DeepSeek, Together, Fireworks, Ollama, LM Studio et tout serveur compatible. Pur à part fetch : tourne dans Bun comme
// dans une page. Aucun en-tête x-stainless. La clé ne part qu'à l'origine du fournisseur (origineAutorisee), contrôlée
// juste avant l'envoi, et une redirection n'est jamais suivie.
import { origineAutorisee, type Fournisseur, type ProfilModele } from "./fournisseurs";
import { envoyer } from "./envoi";
import type { ImageJointe } from "./messages";
import { coutFournisseur } from "./prix-fournisseurs";
import { ErreurClaude, type Jetons } from "./types";

export type ResultatChat = { texte: string; modele: string; jetons: Jetons; cout: number; connu: boolean; arret: string };

// Marge ajoutée au plafond de sortie des fournisseurs qui comptent la réflexion dans max_completion_tokens.
export const MARGE_RAISONNEMENT = 4000;
const REFERER = "https://motionstudio.morain.fr";
const TITRE = "MotionStudio";

// Crédits ou quota épuisés : rien ne passera avant que quelqu'un agisse, même quand l'API répond 429 ou 400.
const CREDITS = /insufficient[_ ](quota|credits?|balance|funds)|exceeded your current quota|credit balance|out of credits?|billing|payment required/i;
const CONTEXTE = /context[_ ]length|maximum context|context window|too many tokens|prompt is too long|reduce the length/i;

type Reponse = {
  model?: string;
  choices?: { message?: { content?: unknown }; finish_reason?: string | null }[];
  error?: { message?: unknown } | string; // OpenRouter : erreur du fournisseur derrière lui, dans une réponse 200
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number }; cost?: number };
};

const texteDe = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (typeof p === "string" ? p : (p as { text?: unknown })?.text ?? "")).map(String).join("") : "";

/** Sortie maximale demandée au fournisseur : la marge de réflexion comprise, sans dépasser celle du modèle. */
export const sortieDemandee = (f: Fournisseur, maxJetons: number, profil: ProfilModele): number =>
  Math.min(f.champSortie === "max_completion_tokens" ? maxJetons + MARGE_RAISONNEMENT : maxJetons, profil.sortieMax ?? Infinity);

export async function appelerChat(o: {
  fournisseur: Fournisseur; cle?: string | null; modele: string; maxJetons: number; prompt: string; images?: ImageJointe[];
  json?: boolean; profil?: ProfilModele;
  effort?: boolean; // demande un raisonnement au plus bas, si le fournisseur l'accepte (Fournisseur.effort), sinon rien
  url?: string; // adresse de base : celle du catalogue par défaut ; hôte local pour Ollama et LM Studio ; liée pour « compatible »
  urlLiee?: string; // « compatible » : l'adresse que l'utilisateur a liée à sa clé
  fetch?: typeof fetch; essais?: number; attente?: number; attendre?: (ms: number) => Promise<void>;
}): Promise<ResultatChat> {
  const f = o.fournisseur;
  if (f.protocole !== "openai") throw new Error(`${f.nom} ne parle pas Chat Completions`);
  const base = o.url ?? f.urlBase;
  if (!base) throw new ErreurClaude(`adresse du serveur manquante pour ${f.nom} : la donner (MS_FOURNISSEUR_URL)`, { definitive: true, code: "adresse" });
  const url = `${base.replace(/\/+$/, "")}/chat/completions`;
  if (!origineAutorisee(f, url, o.urlLiee)) {
    throw new ErreurClaude(`adresse refusée : ${url} n'est pas celle de ${f.nom}, la clé n'y part pas`, { definitive: true, code: "adresse" });
  }
  const profil = o.profil ?? {};
  const images = o.images ?? [];
  const sortie = sortieDemandee(f, o.maxJetons, profil);
  let corps: Record<string, unknown> = {
    model: o.modele,
    messages: [{
      role: "user",
      content: images.length
        ? [{ type: "text", text: o.prompt }, ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.type};base64,${i.base64}` } }))]
        : o.prompt,
    }],
    [f.champSortie]: sortie,
    ...(o.json && profil.json !== "aucun" ? { response_format: { type: "json_object" } } : {}),
    ...(o.effort && f.effort ? { reasoning_effort: f.effort } : {}),
  };
  const entetes: Record<string, string> = {
    "content-type": "application/json",
    ...(o.cle ? { authorization: `Bearer ${o.cle}` } : {}),
    ...(f.id === "openrouter" ? { "HTTP-Referer": REFERER, "X-Title": TITRE } : {}),
  };
  const appeler = o.fetch ?? fetch;
  const attendre = o.attendre ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const essais = o.essais ?? 3;
  let derniere = "";
  for (let essai = 1; essai <= essais; essai++) {
    const { r, brut } = await envoyer(appeler, url, { method: "POST", headers: entetes, body: JSON.stringify(corps), redirect: "error" }, f.nom);
    let json: unknown = null;
    try { json = JSON.parse(brut); } catch { /* corps illisible */ }
    if (r.ok) return lire(f, o.modele, json as Reponse | null, sortie, profil);
    const e = (json as { error?: { message?: unknown; type?: unknown } | string } | null)?.error;
    const message = String(typeof e === "string" ? e : e?.message ?? brut.slice(0, 300));
    const detail = `${message} ${typeof e === "object" ? String(e?.type ?? "") : ""}`;
    derniere = `API ${f.nom}, ${r.status} : ${message}`;
    // Un modèle qui ne raisonne pas refuse reasoning_effort : même appel sans, une fois, sans compter l'essai.
    if (r.status === 400 && "reasoning_effort" in corps && /reasoning|effort/i.test(detail)) { const { reasoning_effort: _, ...sans } = corps; corps = sans; essai--; continue; }
    if (r.status === 401 || r.status === 403) throw new ErreurClaude(`clé API refusée par ${f.nom} (${message})`, { definitive: true, code: "cle-refusee" });
    if (r.status === 402 || CREDITS.test(detail)) throw new ErreurClaude(`crédits ou quota épuisés chez ${f.nom} : ${message}`, { definitive: true, code: "credits" });
    if (r.status === 404) throw new ErreurClaude(`modèle « ${o.modele} » inconnu chez ${f.nom} : ${message}`, { definitive: true, code: "modele-inconnu" });
    if (r.status === 400 && CONTEXTE.test(detail)) throw new ErreurClaude(`contexte dépassé pour le modèle ${o.modele} chez ${f.nom} : ${message}`, { definitive: true, code: "contexte" });
    if (!(r.status === 429 || r.status >= 500)) throw new ErreurClaude(derniere, { code: "api" });
    if (essai < essais) await attendre((o.attente ?? 2000) * essai);
  }
  throw new ErreurClaude(`${derniere} (après ${essais} essais)`, { code: "api-indisponible" });
}

function lire(f: Fournisseur, modeleDemande: string, m: Reponse | null, sortie: number, profil: ProfilModele): ResultatChat {
  const choix = m?.choices?.[0];
  if (!choix && !m?.usage) {
    if (m?.error) throw new ErreurClaude(`API ${f.nom} : ${String(typeof m.error === "string" ? m.error : m.error.message ?? "erreur sans message")}`, { code: "api" });
    throw new ErreurClaude(`réponse de ${f.nom} illisible (pas de choices)`, { code: "api", perdue: true });
  }
  const texte = texteDe(choix?.message?.content);
  const arret = choix?.finish_reason ?? "";
  const u = m!.usage ?? {};
  const cache = u.prompt_tokens_details?.cached_tokens ?? 0;
  const jetons: Jetons = { entree: Math.max(0, (u.prompt_tokens ?? 0) - cache), sortie: u.completion_tokens ?? 0, cacheLecture: cache };
  const { cout, connu } = coutFournisseur(f.id, modeleDemande, jetons, u.cost, profil.prix);
  const facture = { modele: m!.model ?? modeleDemande, jetons, cout, coutConnu: connu, fournisseur: `${f.nom} (clé personnelle)` };
  if (!choix) throw new ErreurClaude(`réponse de ${f.nom} illisible (pas de choices)`, { code: "api", facture });
  if (!texte.trim() && arret === "length") {
    throw new ErreurClaude(`réponse de ${f.nom} vide : coupée par la limite de sortie (finish_reason « length », ${sortie} jetons). Un modèle à raisonnement a pu l'épuiser en réflexion : choisis un autre modèle.`, { code: "sortie-vide", facture });
  }
  return { texte, modele: m!.model ?? modeleDemande, jetons, cout, connu, arret };
}
