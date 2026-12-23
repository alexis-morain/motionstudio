// Catalogue des fournisseurs de modèles (lot F1 du plan fournisseurs, 22/12). Pur : ni disque, ni process.env, ni réseau ;
// partagé par le moteur (fournisseur.ts) et le studio web. Deux protocoles : « openai » (Chat Completions, compatible.ts)
// et « anthropic » (API Messages, messages.ts). L'adresse de chaque fournisseur est fixe : une clé ne part qu'à elle
// (origineAutorisee), sauf « compatible » dont l'adresse est celle que l'utilisateur lie à sa clé.
import type { Niveau } from "./types";

export type JsonMode = "schema" | "objet" | "aucun";
// Profil d'un modèle : un champ absent veut dire inconnu (on tente, l'erreur de l'API est rendue lisible).
// code : sait écrire le code d'une scène libre (TSX avec ms-kit). Connu (vrai) pour les modèles forts des fournisseurs en ligne ;
// absent pour les modèles locaux et « compatible » (les petits modèles y échouent souvent : avertissement, jamais un refus).
export type ProfilModele = { contexte?: number; sortieMax?: number; vision?: boolean; json?: JsonMode; code?: boolean;
  prix?: { entree: number; sortie: number; lectureCache?: number } }; // USD par million de jetons, lu dans la liste d'OpenRouter

export type Fournisseur = {
  id: string;
  nom: string;
  protocole: "openai" | "anthropic";
  urlBase?: string; // absent : donnée par l'utilisateur (compatible)
  variablesCle: string[]; // en plus de MS_CLE_<ID>, dans l'ordre
  formeCle?: RegExp; // forme d'une clé du fournisseur, pour la garde (garde-cle.ts) et les tests
  navigateur: boolean; // appel depuis une page permis (CORS vérifié le 22/12 depuis le studio web)
  local: boolean; // sur la machine de l'utilisateur : pas de clé, coût 0
  champSortie: "max_completion_tokens" | "max_tokens";
  // Le fournisseur accepte `reasoning_effort` (Chat Completions) : le test de connexion le demande au plus bas, pour qu'un modèle
  // qui réfléchit ne dépense pas sa petite sortie en réflexion. Refusé par un modèle qui ne raisonne pas : l'appel est refait sans.
  effort?: "low";
  // Modèles proposés par niveau. RELEVÉS LE 22/12/2026 par veille documentaire, À CONFIRMER au lot de mesure (F5) :
  // identifiants, prix et profils sont ceux annoncés par les pages de chaque fournisseur, pas encore éprouvés ici.
  modeles: Partial<Record<Niveau, string>>;
  profils: Record<string, ProfilModele>;
  profilParDefaut?: ProfilModele;
};

const OBJET = "objet" as const;

export const CATALOGUE: readonly Fournisseur[] = [
  {
    id: "anthropic", nom: "Anthropic", protocole: "anthropic", urlBase: "https://api.anthropic.com/v1/messages",
    variablesCle: [], // MS_CLE_ANTHROPIC seule : ANTHROPIC_API_KEY est lue par Claude Code
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: { fort: "claude-opus-5-5", standard: "claude-sonnet-5-5" },
    profils: { "claude-opus-5-5": { vision: true, code: true }, "claude-sonnet-5-5": { vision: true, code: true }, "claude-haiku-5-5": { vision: true } },
  },
  {
    id: "openai", nom: "OpenAI", protocole: "openai", urlBase: "https://api.openai.com/v1", variablesCle: ["OPENAI_API_KEY"],
    formeCle: /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{40,}|(?<![A-Za-z0-9])sk-(?!ant-)[A-Za-z0-9]{40,}/,
    navigateur: true, local: false, champSortie: "max_completion_tokens", effort: "low",
    modeles: { fort: "gpt-6.3-astra", standard: "gpt-6.2-sol" },
    profils: Object.fromEntries(["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"].map((m) => [m, { contexte: 1_050_000, sortieMax: 128_000, vision: true, json: OBJET }])),
  },
  {
    id: "openrouter", nom: "OpenRouter", protocole: "openai", urlBase: "https://openrouter.ai/api/v1", variablesCle: ["OPENROUTER_API_KEY"],
    formeCle: /sk-or-v1-[A-Za-z0-9]{40,}/,
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: {}, profils: {}, // l'utilisateur choisit ; le profil est lu depuis /models
  },
  {
    id: "groq", nom: "Groq", protocole: "openai", urlBase: "https://api.groq.com/openai/v1", variablesCle: ["GROQ_API_KEY"],
    formeCle: /gsk_[A-Za-z0-9]{40,}/,
    navigateur: true, local: false, champSortie: "max_completion_tokens", effort: "low",
    modeles: { fort: "openai/gpt-oss-120b", standard: "openai/gpt-oss-20b" },
    profils: Object.fromEntries(["openai/gpt-oss-120b", "openai/gpt-oss-20b"].map((m) => [m, { contexte: 131_072, sortieMax: 65_536, vision: false, json: OBJET }])),
  },
  {
    id: "mistral", nom: "Mistral", protocole: "openai", urlBase: "https://api.mistral.ai/v1", variablesCle: ["MISTRAL_API_KEY"],
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: { fort: "mistral-large-4-0", standard: "mistral-5-flash" },
    profils: {
      "mistral-large-4-0": { contexte: 256_000, vision: true, json: OBJET }, // contexte annoncé plus grand : 256 000 par prudence
      "mistral-5-flash": { contexte: 1_000_000, sortieMax: 256_000, json: OBJET },
    },
  },
  {
    id: "gemini", nom: "Google Gemini", protocole: "openai", urlBase: "https://generativelanguage.googleapis.com/v1beta/openai", variablesCle: ["GEMINI_API_KEY"],
    formeCle: /(?<![A-Za-z0-9_-])AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/,
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: { fort: "gemini-4-neon", standard: "gemini-helium" },
    profils: Object.fromEntries(["gemini-4-neon", "gemini-4-carbon", "gemini-helium"].map((m) => [m, { contexte: 1_048_576, sortieMax: 65_536, vision: true, json: OBJET }])),
  },
  {
    id: "deepseek", nom: "DeepSeek", protocole: "openai", urlBase: "https://api.deepseek.com", variablesCle: ["DEEPSEEK_API_KEY"],
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: { fort: "deepseek-v4-pro", standard: "deepseek-flash" },
    profils: {
      "deepseek-v4-pro": { contexte: 1_000_000, sortieMax: 384_000, vision: false, json: OBJET },
      "deepseek-flash": { contexte: 1_000_000, sortieMax: 384_000, vision: true, json: OBJET },
    },
  },
  {
    id: "together", nom: "Together AI", protocole: "openai", urlBase: "https://api.together.xyz/v1", variablesCle: ["TOGETHER_API_KEY"],
    navigateur: true, local: false, champSortie: "max_tokens",
    modeles: { fort: "zai-org/GLM-5.3", standard: "zai-org/GLM-5.3-Flash" },
    profils: Object.fromEntries(["zai-org/GLM-5.3", "zai-org/GLM-5.3-Flash"].map((m) => [m, { contexte: 1_000_000, vision: false }])), // contexte approximatif
  },
  {
    id: "fireworks", nom: "Fireworks AI", protocole: "openai", urlBase: "https://api.fireworks.ai/inference/v1", variablesCle: ["FIREWORKS_API_KEY"],
    navigateur: true, local: false, champSortie: "max_tokens", modeles: {}, profils: {},
  },
  {
    id: "ollama", nom: "Ollama", protocole: "openai", urlBase: "http://localhost:11434/v1", variablesCle: [],
    navigateur: true, local: true, champSortie: "max_tokens", effort: "low", modeles: {}, profils: {},
    profilParDefaut: { contexte: 4096 }, // contexte par défaut d'Ollama, sauf OLLAMA_CONTEXT_LENGTH ou déclaration
  },
  {
    id: "lmstudio", nom: "LM Studio", protocole: "openai", urlBase: "http://localhost:1234/v1", variablesCle: [],
    navigateur: true, local: true, champSortie: "max_tokens", modeles: {}, profils: {},
  },
  {
    id: "compatible", nom: "Serveur compatible OpenAI", protocole: "openai", variablesCle: [],
    navigateur: false, local: false, champSortie: "max_tokens", modeles: {}, profils: {},
  },
];

// Le modèle fort de chaque fournisseur en ligne écrit du code de scène : capacité connue (vrai). Les modèles locaux, ceux
// de « compatible » et ceux que l'utilisateur choisit hors catalogue restent inconnus.
for (const f of CATALOGUE) if (!f.local && f.modeles.fort) (f.profils[f.modeles.fort] ??= {}).code = true;

export const fournisseurDe = (id: string): Fournisseur | undefined => CATALOGUE.find((f) => f.id === id);

/** Variables d'environnement de la clé, dans l'ordre : MS_CLE_<ID>, puis la variable usuelle. Local : aucune. */
export const variablesCle = (f: Fournisseur): string[] => (f.local ? [] : [`MS_CLE_${f.id.toUpperCase()}`, ...f.variablesCle]);

export function cleDe(f: Fournisseur, env: Record<string, string | undefined>): string | undefined {
  for (const v of variablesCle(f)) if (env[v]) return env[v];
  return undefined;
}

/** Modèle d'un niveau : le réglage de l'utilisateur, sinon le défaut du catalogue (absent : à choisir). */
export function modeleDuNiveau(f: Fournisseur, niveau: Niveau, reglages: Partial<Record<Niveau, string>> = {}): string | undefined {
  return reglages[niveau] || f.modeles[niveau];
}

/** Profil d'un modèle : défaut du fournisseur, puis catalogue, puis ce que l'utilisateur déclare. Champ absent : inconnu. */
export function profilDe(f: Fournisseur, modele: string, declare: ProfilModele = {}): ProfilModele {
  return { ...f.profilParDefaut, ...f.profils[modele], ...definis(declare) };
}
const definis = (p: ProfilModele): ProfilModele => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));

type EntreeOpenRouter = {
  id?: string; context_length?: number; architecture?: { input_modalities?: string[] };
  top_provider?: { max_completion_tokens?: number | null }; supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string; input_cache_read?: string }; // USD par jeton ; « -1 » : variable (openrouter/auto)
};
/** Profil d'un modèle d'après une entrée de https://openrouter.ai/api/v1/models. */
export function profilDepuisOpenRouter(m: EntreeOpenRouter): ProfilModele {
  const p: ProfilModele = {};
  if (typeof m.context_length === "number") p.contexte = m.context_length;
  if (typeof m.top_provider?.max_completion_tokens === "number") p.sortieMax = m.top_provider.max_completion_tokens;
  if (m.architecture?.input_modalities) p.vision = m.architecture.input_modalities.includes("image");
  if (m.supported_parameters) p.json = m.supported_parameters.includes("response_format") ? "objet" : "aucun";
  const parMillion = (v?: string) => { const n = v ? Number(v) : NaN; return Number.isFinite(n) && n >= 0 ? n * 1e6 : undefined; };
  const [entree, sortie, lectureCache] = [m.pricing?.prompt, m.pricing?.completion, m.pricing?.input_cache_read].map(parMillion);
  if (entree !== undefined && sortie !== undefined) p.prix = { entree, sortie, ...(lectureCache === undefined ? {} : { lectureCache }) };
  return p;
}

const BOUCLE = new Set(["localhost", "127.0.0.1", "[::1]"]);
function hoteLocal(h: string): boolean {
  if (BOUCLE.has(h) || h.endsWith(".local")) return true;
  const m = h.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/**
 * La clé de ce fournisseur peut-elle partir vers cette adresse ? L'origine du catalogue ; pour un fournisseur local, la
 * boucle locale ou le réseau local ; pour « compatible », l'origine de l'adresse que l'utilisateur a liée à sa clé.
 */
export function origineAutorisee(f: Fournisseur, url: string, urlLiee?: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (f.local) return (u.protocol === "http:" || u.protocol === "https:") && hoteLocal(u.hostname);
  const reference = f.urlBase ?? urlLiee;
  if (!reference) return false;
  try {
    const r = new URL(reference);
    if (!f.urlBase && r.protocol !== "https:" && !hoteLocal(r.hostname)) return false; // compatible : https, ou un serveur local
    return u.origin === r.origin;
  } catch { return false; }
}
