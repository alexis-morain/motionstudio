// Appel de Claude par le Claude Agent SDK (0.3.357), avec le Claude Code de l'utilisateur : branches « local » et
// « cli-client » (local.ts). Isolé de ses réglages : ni CLAUDE.md, ni extensions, ni serveurs MCP, ni outils, sauf Read quand la
// route montre des images. Mesuré le 23/12 sur un message d'un mot : environ 870 jetons d'entrée, contre 34 300 par la
// ligne de commande avec les réglages d'Alexis.
// Le SDK n'est chargé qu'au premier appel, et jamais par le studio web ni par service/ (tests/claude-sdk.test.ts).
import type { Options, SDKAssistantMessageError, SDKMessage, SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { RACINE } from "../chemins";
import { commandeConnexion, envSansSecrets, trouverClaudeCode, type BinaireClaude } from "./claude-code";
import { ErreurClaude, type Jetons, type ReponseClaude } from "./types";

type Env = Record<string, string | undefined>;
export type Interroger = (p: { prompt: string; options: Options }) => AsyncIterable<SDKMessage> & { close?: () => void };
type Sources = NonNullable<Options["settingSources"]>;

export type OptionsSdk = {
  interroger?: Interroger;
  env?: Env;
  trouver?: (env: Env) => BinaireClaude | null;
  // Réglages de l'utilisateur à lire, retenus pour le processus : [] d'abord, ["user"] si sa connexion en dépend.
  memoire?: { sources: Sources };
  delaiMs?: number; // sans réponse au bout de ce temps, l'appel est abandonné
};

// Une scène libre demandée au modèle fort prend une à quatre minutes : quinze veulent dire que Claude Code ne répond plus.
const DELAI_MS = 15 * 60_000;

const MEMOIRE: { sources: Sources } = { sources: [] };
const interrogerSdk = async (): Promise<Interroger> => (await import("@anthropic-ai/claude-agent-sdk")).query as Interroger;

const cheminReel = (c: string) => { try { return realpathSync(resolve(c)); } catch { return resolve(c); } };
/**
 * Read limité aux images de la route. Le prompt porte du texte lu sur des sites : une consigne cachée dans une page ne doit
 * pas pouvoir faire lire un autre fichier de l'utilisateur. Un hook passe avant toute permission, `allowedTools` compris.
 */
function lireSeulement(images: string[]): NonNullable<Options["hooks"]> {
  const permis = new Set(images.map(cheminReel));
  return { PreToolUse: [{ hooks: [async (e) => {
    const x = e as { tool_name?: string; tool_input?: { file_path?: unknown } };
    const f = x.tool_input?.file_path;
    if (x.tool_name === "Read" && typeof f === "string" && permis.has(cheminReel(f))) return {};
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "Seules les images citées par la demande peuvent être lues." } };
  }] }] };
}

/** Un appel : le prompt tel quel, une réponse. `images` : celles que le prompt cite, lues par l'outil Read. */
export async function appelerSdk(a: { prompt: string; modele: string; images: string[] }, o: OptionsSdk = {}): Promise<Omit<ReponseClaude, "fournisseur">> {
  const env = o.env ?? process.env;
  const memoire = o.memoire ?? MEMOIRE;
  const binaire = (o.trouver ?? ((e: Env) => trouverClaudeCode(e, RACINE)))(env);
  if (!binaire) throw claudeAbsent(env);
  const interroger = o.interroger ?? await interrogerSdk();
  const essai = (sources: Sources) => unEssai(interroger, binaire, a.prompt, {
    model: a.modele,
    settingSources: sources,
    strictMcpConfig: true,
    persistSession: false,
    tools: a.images.length ? ["Read"] : [],
    ...(a.images.length ? { allowedTools: ["Read"], hooks: lireSeulement(a.images) } : {}),
    // Le prompt porte du texte lu sur des sites : un « @chemin » ou un « /commande » n'y est que du texte.
    verbatimPrompts: true,
    // Sans titre donné, Claude Code en demande un à Haiku, qui relit tout le prompt : les jetons doublaient (mesuré le 23/12).
    title: "MotionStudio",
    env: envSansSecrets(env),
    pathToClaudeCodeExecutable: binaire.chemin,
  }, o.delaiMs ?? DELAI_MS);
  try {
    return await essai(memoire.sources);
  } catch (e) {
    // Connexion posée dans ses réglages (apiKeyHelper, Bedrock, Vertex) : un seul nouvel essai en les lisant.
    if (!(e instanceof EchecConnexion) || memoire.sources.length) throw e;
    const r = await essai(["user"]);
    memoire.sources = ["user"];
    return r;
  }
}

class EchecConnexion extends ErreurClaude {}

async function unEssai(interroger: Interroger, binaire: BinaireClaude, prompt: string, options: Options, delaiMs: number): Promise<Omit<ReponseClaude, "fournisseur">> {
  let resultat: SDKResultMessage | null = null;
  let type: SDKAssistantMessageError | undefined;
  let limite = false;
  let levee: unknown;
  let journal = "";
  const requete = interroger({ prompt, options: { ...options, stderr: (t) => { journal = (journal + t).slice(-400); } } });
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const expire = new Promise<never>((_, refuser) => {
    minuteur = setTimeout(() => refuser(new Error(`aucune réponse en ${Math.round(delaiMs / 60_000)} minutes`)), delaiMs);
  });
  const suite = requete[Symbol.asyncIterator]();
  try {
    for (;;) {
      const { value: m, done } = await Promise.race([suite.next(), expire]);
      if (done) break;
      if (m.type === "assistant") type = m.error; // une erreur suivie d'une vraie réponse ne compte plus
      else if (m.type === "rate_limit_event") limite = m.rate_limit_info.status === "rejected";
      else if (m.type === "result") { resultat = m; break; } // la réponse est là : ne pas attendre que le binaire se ferme
    }
  } catch (e) {
    levee = e;
  } finally {
    clearTimeout(minuteur);
    requete.close?.(); // jamais de processus claude laissé derrière nous
  }
  if (resultat?.subtype === "success" && !resultat.is_error) return lireResultat(resultat);

  const dite = resultat?.subtype === "success" ? resultat.result : resultat?.errors.join(" ; ");
  const raison = sansIdentite(dite || (levee ? String((levee as Error)?.message ?? levee) : "") || journal.trim() || "aucune réponse");
  if ((levee as { code?: string } | undefined)?.code === "ENOENT") throw claudeAbsent(options.env ?? {});
  const statut = resultat?.subtype === "success" ? resultat.api_error_status : null;
  throw erreurDe(type ?? parStatut(statut) ?? (limite ? "rate_limit" : undefined), raison, binaire);
}

// Les messages de Claude Code vont au journal du film : ni adresse mail, ni organisation du compte.
export const sansIdentite = (t: string) => t
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[adresse]")
  .replace(/\b(?:org_\w+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/gi, "[identifiant]")
  .replace(/\b(org(?:ani[sz]ation)?(?:[ _]?(?:name|id))?["']?\s*[:=]\s*)(?:["'“«][^"'”»]*["'”»]|[^,;.)}\n]+)/gi, "$1[organisation]")
  .replace(/\b([Oo]rgani[sz]ation\s+)(?:["'“«][^"'”»]*["'”»]|\p{Lu}[\p{L}\d&.-]*(?:\s+\p{Lu}[\p{L}\d&.-]*)*)/gu, "$1[organisation]");

const parStatut = (s: number | null | undefined): SDKAssistantMessageError | undefined =>
  s === 401 ? "authentication_failed" : s === 429 ? "rate_limit" : undefined;

function erreurDe(type: SDKAssistantMessageError | undefined, raison: string, binaire: BinaireClaude): ErreurClaude {
  switch (type) {
    case "authentication_failed":
    case "cloud_credential_error":
      return new EchecConnexion(`Claude Code n'est pas connecté (${raison}) : dans l'app, Réglages puis « Se connecter » ; sinon, dans un terminal, ${commandeConnexion(binaire)}, puis relancer`, { definitive: true, code: "claude-connexion" });
    // Connecté, mais le compte ne peut pas servir : c'est à voir avec Anthropic, ou avec l'administrateur du compte.
    case "oauth_org_not_allowed":
    case "account_on_hold":
    case "verification_required":
      return new ErreurClaude(`Ce compte Claude ne peut pas être utilisé pour l'instant : ${raison}`, { definitive: true, code: "claude-connexion" });
    // Claude Code a déjà réessayé une limite passagère avant de la rendre.
    case "rate_limit":
    case "billing_error":
      return new ErreurClaude(`Limite du compte Claude atteinte : ${raison}`, { definitive: true, code: "quota" });
    case "model_not_found":
    case "invalid_request":
      return new ErreurClaude(`Claude Code a refusé la demande : ${raison}`, { definitive: true, code: "claude-code" });
    default:
      return new ErreurClaude(`Claude Code a échoué : ${raison}`, { code: "claude-code" });
  }
}

const claudeAbsent = (env: Env) => new ErreurClaude(
  env.MS_CLAUDE_BIN
    ? `Claude Code introuvable à l'adresse donnée par MS_CLAUDE_BIN (${env.MS_CLAUDE_BIN})`
    : "Claude Code est introuvable sur cet ordinateur : dans l'app, Réglages puis « Installer » ; sinon l'installer (claude.com/claude-code), s'y connecter, puis relancer",
  { definitive: true, code: "claude-absent" });

/** Texte, coût annoncé (prix API de l'appel, indicatif sur un abonnement), jetons de tous les modèles, modèle principal. */
function lireResultat(r: Extract<SDKResultMessage, { subtype: "success" }>): Omit<ReponseClaude, "fournisseur"> {
  const parModele = Object.entries(r.modelUsage);
  const jetons: Jetons = { entree: 0, sortie: 0, cacheLecture: 0, cacheEcriture: 0 };
  for (const [, u] of parModele) {
    jetons.entree += u.inputTokens;
    jetons.sortie += u.outputTokens;
    jetons.cacheLecture! += u.cacheReadInputTokens;
    jetons.cacheEcriture! += u.cacheCreationInputTokens;
  }
  const principal = parModele.sort((a, b) => b[1].costUSD - a[1].costUSD)[0]?.[0] ?? "inconnu";
  return { texte: r.result, cout: r.total_cost_usd, jetons, modele: principal };
}
