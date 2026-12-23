// Appel de l'API Messages d'Anthropic, sans SDK (fetch seul) : partagé par la branche « clé personnelle » du moteur et
// par le service Cloudflare (mode crédits). Pur à part fetch : tourne dans Bun comme dans un Worker.
import { envoyer } from "./envoi";
import { coutDe, prixConnu } from "./prix";
import { ErreurClaude, type Jetons } from "./types";

export const URL_MESSAGES = "https://api.anthropic.com/v1/messages";
export type ImageJointe = { type: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; base64: string };
export type ResultatMessages = { texte: string; modele: string; jetons: Jetons; cout: number; connu: boolean; arret: string };

type ErreurApi = { error?: { type?: string; message?: string } };

// Plafond de dépense de l'organisation atteint, ou solde de crédits vide : rien ne passera avant que quelqu'un agisse.
const PLAFOND = /usage limit|spend(ing)? limit|credit balance|billing/i;

export async function appelerMessages(o: {
  cle: string; modele: string; maxJetons: number; prompt: string; images?: ImageJointe[];
  fetch?: typeof fetch; url?: string; essais?: number; attente?: number;
  // En-têtes en plus : `anthropic-dangerous-direct-browser-access` quand la page appelle Anthropic elle-même (lot W7).
  entetes?: Record<string, string>;
}): Promise<ResultatMessages> {
  const f = o.fetch ?? fetch;
  const corps = {
    model: o.modele,
    max_tokens: o.maxJetons,
    // Cache du prompt : les essais d'une même boucle (scène libre, storyboard refusé) relisent le même début.
    cache_control: { type: "ephemeral" },
    messages: [{
      role: "user",
      content: [
        ...(o.images ?? []).map((i) => ({ type: "image", source: { type: "base64", media_type: i.type, data: i.base64 } })),
        { type: "text", text: o.prompt },
      ],
    }],
  };
  const essais = o.essais ?? 3;
  let derniere = "";
  for (let essai = 1; essai <= essais; essai++) {
    const { r, brut } = await envoyer(f, o.url ?? URL_MESSAGES, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": o.cle, "anthropic-version": "2023-06-01", ...o.entetes },
      body: JSON.stringify(corps),
    }, "Anthropic");
    let json: unknown = null;
    try { json = JSON.parse(brut); } catch { /* corps illisible */ }
    if (r.ok) {
      if (!json || typeof json !== "object") throw new ErreurClaude("réponse d'Anthropic illisible", { code: "api", perdue: true });
      if (!Array.isArray((json as { content?: unknown }).content)) {
        const dite = (json as ErreurApi).error?.message;
        throw new ErreurClaude(dite ? `API Anthropic : ${dite}` : "réponse d'Anthropic illisible", { code: "api", perdue: !dite });
      }
      const m = json as { model?: string; content?: { type: string; text?: string }[]; stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } };
      const u = m.usage ?? {};
      const jetons: Jetons = { entree: u.input_tokens ?? 0, sortie: u.output_tokens ?? 0, cacheLecture: u.cache_read_input_tokens ?? 0, cacheEcriture: u.cache_creation_input_tokens ?? 0 };
      const modele = m.model ?? o.modele;
      const texte = (m.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
      // Prix du modèle qui a répondu, sinon du modèle demandé ; aucun des deux : inconnu (la réponse, payée, est gardée).
      const tarif = [modele, o.modele].find(prixConnu);
      return { texte, modele, jetons, cout: tarif ? coutDe(tarif, jetons) : 0, connu: !!tarif, arret: m.stop_reason ?? "" };
    }
    const e = (json as ErreurApi | null)?.error;
    const message = e?.message ?? brut.slice(0, 300);
    derniere = `API Anthropic, ${r.status} ${e?.type ?? ""} : ${message}`.replace(/\s+:/, " :");
    if (r.status === 401 || r.status === 403) throw new ErreurClaude(`clé API refusée par Anthropic (${message})`, { definitive: true, code: "cle-refusee" });
    if (PLAFOND.test(message) || r.status === 402) throw new ErreurClaude(`plafond de dépense Anthropic atteint : ${message}`, { definitive: true, code: "plafond-anthropic" });
    const passagere = r.status === 429 || r.status === 529 || r.status >= 500;
    if (!passagere) throw new ErreurClaude(derniere, { code: "api" });
    if (essai < essais) await attendre((o.attente ?? 2000) * essai);
  }
  throw new ErreurClaude(`${derniere} (après ${essais} essais)`, { code: "api-indisponible" });
}

const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
