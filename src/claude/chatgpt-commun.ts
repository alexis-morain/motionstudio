// Abonnement ChatGPT (lot F7) : « Sign in with ChatGPT, ChatGPT plan usage », la voie officielle d'OpenAI pour les
// clients libres hébergés en local (developers.openai.com/siwc/token-sharing-open-source, lu le 22/12/2026). Partie pure :
// ni disque, ni process.env ; fetch et WebCrypto seulement. OAuth PKCE S256 sur auth.openai.com, enregistrement
// dynamique, validation de l'ID token (JWKS), jetons, inférence par POST /v1/responses en flux (SSE), liste des modèles.
// Les jetons ne sortent jamais d'ici que vers auth.openai.com et api.openai.com ; aucun message d'erreur ne les porte.
import { ErreurClaude } from "./types";

export const URL_AUTORISATION = "https://auth.openai.com/api/accounts/authorize";
export const URL_JETON = "https://auth.openai.com/api/accounts/oauth/token";
export const URL_DECOUVERTE = "https://auth.openai.com/.well-known/openid-configuration";
export const URL_RESPONSES = "https://api.openai.com/v1/responses";
export const URL_MODELES = "https://api.openai.com/v1/models";
export const RESSOURCE = "https://api.openai.com/v1";
export const EMETTEUR = "https://auth.openai.com";
export const CLIENT_DYNAMIQUE = "dynamic_agent_client";
export const NOM_AGENT = "MotionStudio";
export const PORT_RETOUR = 1455;
export const CHEMIN_RETOUR = "/auth/callback";
export const PORTEE_ABONNEMENT = "chatgpt.tokens.use.direct";
export const PORTEES = ["openid", "profile", "email", "offline_access", "resource.invoke", PORTEE_ABONNEMENT];
export const LIEN_USAGE = "https://chatgpt.com/settings/usage";
export const FOURNISSEUR_CHATGPT = "Abonnement ChatGPT (compris dans l'abonnement)";
export const MARGE_RENOUVELLEMENT_S = 300;

type F = typeof fetch;
const enc = new TextEncoder();

// ─── Encodages ─────────────────────────────────────────────────────────────

export const b64u = (b: Uint8Array): string => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const deB64u = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const aleatoire = (octets: number): string => b64u(crypto.getRandomValues(new Uint8Array(octets)));
export const uuidHote = (): string => `urn:uuid:${crypto.randomUUID()}`;

export async function creerPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = aleatoire(48);
  return { verifier, challenge: b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier)))) };
}

// ─── Enregistrement d'un compte ────────────────────────────────────────────

export type Jetons = { id_token: string; access_token: string; refresh_token: string; token_type: string; expires_in: number; expires_at: number; scopes: string[]; saved_at: string };
// Un compte : l'identité validée, le client émis, l'hôte, et (connecté) les jetons. Après une déconnexion, les jetons sont
// retirés et le reste est gardé (client_id, hôte) pour une reconnexion sans nouvel enregistrement.
export type Enregistrement = {
  email?: string; issuer: string; subject: string; client_id: string; ext_agent_host_id: string;
  jetons: Jetons | null;
  id_token_indice?: string; // dernier ID token, gardé pour id_token_hint
  accueil_vu?: boolean; // le message de première connexion a été montré
};

export const portees = (s: unknown): string[] => (typeof s === "string" ? s.split(/\s+/).filter(Boolean) : []);
export const aLAbonnement = (p: string[]) => p.includes(PORTEE_ABONNEMENT);

/** Remplace tout jeton connu et tout JWT dans un texte : rien de secret ne passe dans un message ou un journal. */
export function epurer(texte: string, secrets: (string | undefined | null)[] = []): string {
  let t = texte;
  for (const s of secrets) if (s && s.length >= 8) t = t.split(s).join("[jeton]");
  // Un JWT, ou toute suite opaque de 40 caractères et plus (refresh token, clé) : un message d'erreur n'en porte pas.
  return t.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[jeton]").replace(/[A-Za-z0-9_-]{40,}/g, "[jeton]");
}
const secretsDe = (j?: Jetons | null) => [j?.access_token, j?.refresh_token, j?.id_token];

// ─── Autorisation ──────────────────────────────────────────────────────────

export type DemandeAutorisation = {
  clientId: string; // CLIENT_DYNAMIQUE au premier enregistrement, sinon le client émis
  redirect: string; state: string; nonce: string; challenge: string; hoteId: string;
  idTokenHint?: string; loginHint?: string;
  force?: boolean; // reconsentement : prompt=consent
};

export function urlAutorisation(d: DemandeAutorisation): string {
  const p = new URLSearchParams();
  p.set("client_id", d.clientId);
  if (d.clientId === CLIENT_DYNAMIQUE) p.set("agent_name_hint", NOM_AGENT); // seulement à l'enregistrement
  p.set("ext_agent_host_id", d.hoteId);
  if (d.idTokenHint) p.set("id_token_hint", d.idTokenHint);
  if (d.loginHint) p.set("login_hint", d.loginHint);
  p.set("response_type", "code");
  p.set("redirect_uri", d.redirect);
  p.set("scope", PORTEES.join(" "));
  p.set("resource", RESSOURCE);
  p.set("state", d.state);
  p.set("nonce", d.nonce);
  p.set("code_challenge_method", "S256");
  p.set("code_challenge", d.challenge);
  if (d.force) p.set("prompt", "consent");
  return `${URL_AUTORISATION}?${p.toString()}`;
}

/** Adresse de retour à l'écoute sur la boucle locale : 127.0.0.1 (jamais localhost), seul le port varie. */
export const adresseRetour = (port: number) => `http://127.0.0.1:${port}${CHEMIN_RETOUR}`;

export type Retour = { code: string; clientId?: string; portees?: string[] };
/** Lit le retour du navigateur : état vérifié d'abord, refus d'un client différent de celui attendu. */
export function lireRetour(url: URL, attendu: { state: string; clientId: string }): Retour {
  if (url.searchParams.get("state") !== attendu.state) throw new ErreurClaude("retour de ChatGPT refusé : l'état ne correspond pas à la connexion en cours (essaie de nouveau)", { definitive: true, code: "chatgpt-etat" });
  const err = url.searchParams.get("error");
  if (err === "access_denied") throw new ErreurClaude("connexion à ChatGPT refusée dans le navigateur : l'accès n'a pas été accordé", { definitive: true, code: "chatgpt-refus" });
  if (err) throw new ErreurClaude(`ChatGPT a refusé la connexion (${epurer(err).slice(0, 80)})`, { definitive: true, code: "chatgpt-refus" });
  const code = url.searchParams.get("code");
  if (!code) throw new ErreurClaude("retour de ChatGPT sans code d'autorisation", { definitive: true, code: "chatgpt-retour" });
  const clientId = url.searchParams.get("client_id") ?? undefined;
  if (attendu.clientId === CLIENT_DYNAMIQUE) {
    if (!clientId || clientId === CLIENT_DYNAMIQUE) throw new ErreurClaude("enregistrement incomplet : ChatGPT n'a pas rendu de client_id", { definitive: true, code: "chatgpt-retour" });
  } else if (clientId && clientId !== attendu.clientId) {
    throw new ErreurClaude("retour de ChatGPT refusé : le client ne correspond pas à ce compte", { definitive: true, code: "chatgpt-retour" });
  }
  return { code, clientId, portees: url.searchParams.has("scope") ? portees(url.searchParams.get("scope")) : undefined };
}

// ─── Jetons ────────────────────────────────────────────────────────────────

const REFRESH_INUTILISABLE = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"]);

type ReponseJeton = { access_token?: string; refresh_token?: string; id_token?: string; token_type?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };

async function posterFormulaire(url: string, champs: Record<string, string>, f: F): Promise<{ status: number; json: ReponseJeton; corps: string }> {
  let r: Response;
  try {
    r = await f(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(champs).toString(), redirect: "error" });
  } catch (e) { throw new ErreurClaude(`ChatGPT injoignable (${epurer(String((e as Error)?.message ?? e)).slice(0, 120)})`, { code: "chatgpt-reseau" }); }
  const corps = await r.text();
  let json: ReponseJeton = {};
  try { json = JSON.parse(corps); } catch { /* corps illisible */ }
  return { status: r.status, json, corps };
}

export type ResultatJeton = { jetons: Jetons; scopeRendu: boolean };
function jetonsDe(j: ReponseJeton, maintenant: number, ancien?: Jetons | null): Jetons {
  if (!j.access_token || !j.refresh_token && !ancien?.refresh_token) throw new ErreurClaude("réponse de ChatGPT sans jetons utilisables", { code: "chatgpt-jeton" });
  const dureeS = Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
  return {
    id_token: j.id_token ?? ancien?.id_token ?? "", access_token: j.access_token, refresh_token: j.refresh_token ?? ancien!.refresh_token,
    token_type: j.token_type ?? "Bearer", expires_in: dureeS, expires_at: maintenant + dureeS * 1000,
    scopes: j.scope ? portees(j.scope) : ancien?.scopes ?? [], saved_at: new Date(maintenant).toISOString(),
  };
}

/** Code refusé à l'échange (invalid_grant) : la doc d'OpenAI demande de le jeter et de refaire une autorisation. */
export const codeRefuse = (e: unknown): boolean => e instanceof ErreurClaude && e.code === "chatgpt-echange" && e.message.includes("(invalid_grant");

export async function echangerCode(o: { clientId: string; code: string; verifier: string; redirect: string; fetch?: F; maintenant?: number }): Promise<Jetons> {
  const r = await posterFormulaire(URL_JETON, { grant_type: "authorization_code", client_id: o.clientId, code: o.code, code_verifier: o.verifier, redirect_uri: o.redirect, resource: RESSOURCE }, o.fetch ?? fetch);
  if (r.status !== 200) {
    const code = r.json.error ?? `http ${r.status}`;
    // L'explication d'OpenAI dit la vraie cause (invalid_grant en couvre plusieurs) ; épurée, jamais de jeton.
    const detail = typeof r.json.error_description === "string" ? ` : ${epurer(r.json.error_description).slice(0, 160)}` : "";
    throw new ErreurClaude(`échange du code refusé par ChatGPT (${epurer(String(code)).slice(0, 80)}${detail})${code === "invalid_grant" ? ", relance la connexion" : ""}`, { definitive: r.status < 500, code: "chatgpt-echange" });
  }
  return jetonsDe(r.json, o.maintenant ?? Date.now());
}

/** Renouvelle les jetons. Refresh inutilisable : erreur définitive « session » ; réseau ou 5xx : transitoire (rien n'est effacé). */
export async function renouveler(o: { clientId: string; jetons: Jetons; fetch?: F; maintenant?: number }): Promise<Jetons> {
  const r = await posterFormulaire(URL_JETON, { grant_type: "refresh_token", client_id: o.clientId, refresh_token: o.jetons.refresh_token, resource: RESSOURCE }, o.fetch ?? fetch);
  if (r.status === 200) return jetonsDe(r.json, o.maintenant ?? Date.now(), o.jetons);
  const code = String(r.json.error ?? "");
  if (REFRESH_INUTILISABLE.has(code)) throw new ErreurClaude("la session ChatGPT a expiré ou a été révoquée : reconnecte-toi (ms connecter chatgpt, ou Réglages de l'app)", { definitive: true, code: "chatgpt-session" });
  if (code === "invalid_client") throw new ErreurClaude("ChatGPT ne reconnaît plus ce client : reconnecte-toi pour en enregistrer un nouveau", { definitive: true, code: "chatgpt-client" });
  throw new ErreurClaude(`renouvellement de la session ChatGPT impossible pour l'instant (${r.status}) : réessaie plus tard, la connexion est gardée`, { code: "chatgpt-reseau" });
}

export const proche = (j: Jetons, maintenant = Date.now(), margeS = MARGE_RENOUVELLEMENT_S) => j.expires_at - maintenant <= margeS * 1000;

// ─── Découverte, JWKS, ID token ────────────────────────────────────────────

export type Decouverte = { issuer: string; jwks_uri: string; revocation_endpoint?: string };
export type Jwks = { keys: (JsonWebKey & { kid?: string })[] };
let decouverteCache: Promise<{ d: Decouverte; jwks: Jwks }> | null = null;
export const oublierDecouverte = () => { decouverteCache = null; };

export function lireDecouverte(f: F = fetch): Promise<{ d: Decouverte; jwks: Jwks }> {
  decouverteCache ??= (async () => {
    const r = await f(URL_DECOUVERTE, { headers: { accept: "application/json" }, redirect: "error" });
    if (!r.ok) throw new ErreurClaude(`configuration OpenID d'OpenAI illisible (${r.status})`, { code: "chatgpt-reseau" });
    const d = await r.json() as Decouverte;
    if (!d.jwks_uri || !d.jwks_uri.startsWith("https://")) throw new ErreurClaude("configuration OpenID d'OpenAI sans jwks_uri", { code: "chatgpt-reseau" });
    const k = await f(d.jwks_uri, { headers: { accept: "application/json" }, redirect: "error" });
    if (!k.ok) throw new ErreurClaude(`clés de signature d'OpenAI illisibles (${k.status})`, { code: "chatgpt-reseau" });
    return { d, jwks: await k.json() as Jwks };
  })().catch((e) => { decouverteCache = null; throw e; });
  return decouverteCache;
}

const ALGOS: Record<string, { import: RsaHashedImportParams | EcKeyImportParams; verify: AlgorithmIdentifier | EcdsaParams }> = {
  RS256: { import: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
  RS384: { import: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-384" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
  RS512: { import: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-512" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
  ES256: { import: { name: "ECDSA", namedCurve: "P-256" }, verify: { name: "ECDSA", hash: "SHA-256" } },
};
const refus = (m: string) => new ErreurClaude(`ID token de ChatGPT refusé : ${m}`, { definitive: true, code: "chatgpt-id-token" });
const json = (s: string) => JSON.parse(new TextDecoder().decode(deB64u(s)));

export type Identite = { sub: string; email?: string; name?: string; aud: string | string[]; iss: string; exp: number; nonce?: string };

export async function validerIdToken(idToken: string, o: { jwks: Jwks; issuer: string; clientId: string; nonce: string; maintenant?: number }): Promise<Identite> {
  const morceaux = idToken.split(".");
  if (morceaux.length !== 3) throw refus("forme invalide");
  let entete: { alg?: string; kid?: string }; let charge: Identite;
  try { entete = json(morceaux[0]); charge = json(morceaux[1]); } catch { throw refus("illisible"); }
  const algo = ALGOS[entete.alg ?? ""];
  if (!algo) throw refus(`algorithme « ${String(entete.alg).slice(0, 12)} » non pris en charge`);
  const candidates = o.jwks.keys.filter((k) => (!entete.kid || k.kid === entete.kid));
  let ok = false;
  for (const jwk of candidates) {
    try {
      const cle = await crypto.subtle.importKey("jwk", { ...jwk, alg: undefined, use: undefined, key_ops: undefined } as JsonWebKey, algo.import, false, ["verify"]);
      if (await crypto.subtle.verify(algo.verify, cle, deB64u(morceaux[2]), enc.encode(`${morceaux[0]}.${morceaux[1]}`))) { ok = true; break; }
    } catch { /* clé qui ne convient pas : suivante */ }
  }
  if (!ok) throw refus("signature non reconnue");
  if (charge.iss !== o.issuer) throw refus("émetteur inattendu");
  const aud = Array.isArray(charge.aud) ? charge.aud : [charge.aud];
  if (!aud.includes(o.clientId)) throw refus("audience différente du client");
  if (!(Number(charge.exp) * 1000 > (o.maintenant ?? Date.now()) - 60_000)) throw refus("expiré");
  if (charge.nonce !== o.nonce) throw refus("nonce différent");
  if (!charge.sub) throw refus("sans identité");
  return charge;
}

// ─── Révocation ────────────────────────────────────────────────────────────

/** Révoque le refresh token. Vrai si OpenAI a confirmé (200) ; faux si impossible (réseau, 5xx) après les essais. */
export async function revoquer(o: { clientId: string; jetons: Jetons; fetch?: F; essais?: number; attente?: number }): Promise<boolean> {
  const f = o.fetch ?? fetch;
  try {
    const { d } = await lireDecouverte(f);
    if (!d.revocation_endpoint) return false;
    for (let i = 1; i <= (o.essais ?? 3); i++) {
      try {
        const r = await f(d.revocation_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: o.jetons.refresh_token, token_type_hint: "refresh_token", client_id: o.clientId }).toString(), redirect: "error" });
        if (r.status === 200) return true;
        if (r.status < 500) return false;
      } catch { /* réseau : on réessaie */ }
      if (i < (o.essais ?? 3)) await new Promise((ok) => setTimeout(ok, (o.attente ?? 500) * i));
    }
  } catch { /* découverte impossible */ }
  return false;
}

// ─── Modèles ───────────────────────────────────────────────────────────────

export type ModeleChatgpt = { slug: string; display_name: string };
export async function listerModeles(jeton: string, f: F = fetch): Promise<ModeleChatgpt[]> {
  let r: Response;
  try { r = await f(URL_MODELES, { headers: { authorization: `Bearer ${jeton}`, accept: "application/json" }, redirect: "error" }); }
  catch (e) { throw new ErreurClaude(`liste des modèles ChatGPT injoignable (${epurer(String((e as Error)?.message ?? e), [jeton]).slice(0, 100)})`, { code: "chatgpt-reseau" }); }
  const corps = await r.text();
  if (!r.ok) throw erreurAdmission(r.status, corps, [jeton]);
  let j: { models?: { slug?: string; display_name?: string; visibility?: string }[] } = {};
  try { j = JSON.parse(corps); } catch { /* illisible */ }
  return (j.models ?? []).filter((m) => m.visibility === "list" && typeof m.slug === "string").map((m) => ({ slug: m.slug!, display_name: m.display_name ?? m.slug! }));
}

// ─── Erreurs de l'API ──────────────────────────────────────────────────────

type CorpsErreur = { detail?: unknown; error?: { code?: string; param?: string; message?: string } };
const lire = (corps: string): CorpsErreur => { try { return JSON.parse(corps); } catch { return {}; } };

/** Erreur d'une réponse HTTP avant le flux (admission `{detail}` ou erreur structurée), sans jamais citer un jeton. */
export function erreurAdmission(status: number, corps: string, secrets: (string | undefined | null)[] = []): ErreurClaude {
  const c = lire(corps);
  const texte = epurer(String(c.error?.message ?? (typeof c.detail === "string" ? c.detail : corps.slice(0, 200))), secrets).slice(0, 300);
  return erreurCode(c.error?.code, c.error?.param, status, texte);
}

export function erreurCode(code: string | undefined, param: string | undefined, status: number, texte: string): ErreurClaude {
  switch (code) {
    case "subscription_sharing_usage_limit_exceeded":
      return new ErreurClaude(`limite d'usage de ton abonnement ChatGPT atteinte (la limite du plan, ou celle fixée pour MotionStudio). Gère l'usage : ${LIEN_USAGE}`, { definitive: true, code: "chatgpt-limite" });
    case "subscription_sharing_user_not_eligible":
      return new ErreurClaude("ton abonnement ChatGPT (ou ton espace de travail) ne permet pas cet usage : choisis une clé API à la place", { definitive: true, code: "chatgpt-non-eligible" });
    case "subscription_sharing_unsupported_capability":
      return new ErreurClaude(`cette demande n'est pas prise en charge avec l'abonnement ChatGPT${param ? ` (champ « ${epurer(param).slice(0, 60)} »)` : ""} : ${texte}`, { definitive: true, code: "chatgpt-capacite" });
    case "subscription_sharing_usage_unavailable":
    case "subscription_sharing_user_unavailable":
      return new ErreurClaude(`l'usage de l'abonnement ChatGPT ne peut pas être vérifié pour l'instant : ${texte}`, { code: "chatgpt-indisponible" });
    case "subscription_sharing_invalid_user":
      return new ErreurClaude("ChatGPT n'a pas pu valider ton identité : reconnecte-toi (ms connecter chatgpt)", { definitive: true, code: "chatgpt-session" });
    case "subscription_sharing_route_not_supported":
    case "chatpass_v2_scope_not_authorized":
    case "chatpass_v2_invalid_authorization_context":
      return new ErreurClaude(`ChatGPT refuse cette demande avec l'abonnement (${epurer(code)}) : ${texte}`, { definitive: true, code: "chatgpt-refuse" });
  }
  if (status === 401) return new ErreurClaude(`ChatGPT n'accepte pas la connexion (${texte}) : reconnecte-toi (ms connecter chatgpt)`, { definitive: true, code: "chatgpt-session" });
  if (status === 403) return new ErreurClaude(`ChatGPT refuse l'accès (${texte}) : une règle du compte ou de la région l'empêche`, { definitive: true, code: "chatgpt-refuse" });
  if (status === 503 || status === 429 || status >= 500) return new ErreurClaude(`ChatGPT indisponible (${status}) : ${texte}`, { code: "chatgpt-indisponible" });
  return new ErreurClaude(`ChatGPT : ${status} ${texte}`, { code: "chatgpt-api" });
}

// ─── Flux (SSE) ────────────────────────────────────────────────────────────

export type ResultatResponses = { texte: string; modele: string; jetons: { entree: number; sortie: number; cacheLecture?: number } };

/** Lit un flux SSE par morceaux de taille quelconque (y compris au milieu d'un caractère) jusqu'à response.completed. */
export async function lireFlux(corps: ReadableStream<Uint8Array>, demande: string, secrets: (string | undefined | null)[] = []): Promise<ResultatResponses> {
  const lecteur = corps.getReader();
  const dec = new TextDecoder("utf-8");
  let tampon = "";
  let texte = "";
  let fin: { modele?: string; usage?: Record<string, unknown>; sortie?: string } | null = null;
  const traiter = (bloc: string) => {
    const data = bloc.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
    if (!data || data === "[DONE]") return;
    let e: { type?: string; delta?: string; response?: { model?: string; usage?: Record<string, unknown>; error?: { code?: string; param?: string; message?: string }; incomplete_details?: { reason?: string }; output?: { content?: { type?: string; text?: string }[] }[] }; error?: { code?: string; param?: string; message?: string }; code?: string; message?: string; param?: string };
    try { e = JSON.parse(data); } catch { return; }
    switch (e.type) {
      case "response.output_text.delta": if (typeof e.delta === "string") texte += e.delta; break;
      case "response.completed": {
        const sortie = (e.response?.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("");
        fin = { modele: e.response?.model, usage: e.response?.usage, sortie };
        break;
      }
      case "response.failed": {
        const er = e.response?.error;
        throw erreurCode(er?.code, er?.param, 500, epurer(er?.message ?? "la réponse a échoué", secrets).slice(0, 300));
      }
      case "response.incomplete":
        throw new ErreurClaude(`réponse de ChatGPT incomplète (${epurer(e.response?.incomplete_details?.reason ?? "raison inconnue", secrets).slice(0, 80)})`, { code: "chatgpt-incomplet" });
      case "error": {
        const er = e.error ?? e;
        throw erreurCode(er.code, er.param, 500, epurer(er.message ?? "erreur dans le flux", secrets).slice(0, 300));
      }
    }
  };
  for (;;) {
    const { done, value } = await lecteur.read();
    if (value) tampon += dec.decode(value, { stream: true });
    if (done) tampon += dec.decode();
    let m: RegExpMatchArray | null;
    while ((m = tampon.match(/\r?\n\r?\n/)) && m.index !== undefined) {
      traiter(tampon.slice(0, m.index));
      tampon = tampon.slice(m.index + m[0].length);
    }
    if (done) { if (tampon.trim()) traiter(tampon); break; }
  }
  if (!fin) throw new ErreurClaude(`le flux de ChatGPT s'est arrêté avant la fin (${demande}) : réessaie`, { code: "chatgpt-flux" });
  const f = fin as { modele?: string; usage?: Record<string, unknown>; sortie?: string };
  const u = (f.usage ?? {}) as { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } };
  const cache = u.input_tokens_details?.cached_tokens ?? 0;
  return {
    texte: texte || f.sortie || "", modele: f.modele ?? demande,
    jetons: { entree: Math.max(0, (u.input_tokens ?? 0) - cache), sortie: u.output_tokens ?? 0, cacheLecture: cache },
  };
}

export type ImageData = { type: string; base64: string };

/** Corps de POST /v1/responses : seulement les champs que le flux d'abonnement accepte. */
export function corpsResponses(o: { modele: string; prompt: string; images?: ImageData[]; instructions?: string }) {
  return {
    model: o.modele,
    ...(o.instructions ? { instructions: o.instructions } : {}),
    input: [{ role: "user", content: [
      { type: "input_text", text: o.prompt },
      ...(o.images ?? []).map((i) => ({ type: "input_image", image_url: `data:${i.type};base64,${i.base64}` })),
    ] }],
    store: false,
    stream: true,
  };
}

/**
 * Un appel d'inférence. `jeton(forcer)` rend l'access token (renouvelé si `forcer`). Une 401 relance une fois avec un
 * jeton renouvelé ; 429/5xx et codes « indisponible » : essais bornés ; le reste est définitif quand l'API le dit.
 */
export async function appelerResponses(o: {
  jeton: (forcer?: boolean) => Promise<string>; modele: string; prompt: string; images?: ImageData[]; instructions?: string;
  fetch?: F; essais?: number; attente?: number; attendre?: (ms: number) => Promise<void>;
}): Promise<ResultatResponses> {
  const f = o.fetch ?? fetch;
  const corps = JSON.stringify(corpsResponses(o));
  const essais = o.essais ?? 3;
  const attendre = o.attendre ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  let derniere: ErreurClaude | null = null;
  let renouvele = false;
  let renouvelePar: string | null = null; // jeton rendu par un renouvellement forcé, utilisé tel quel au tour suivant
  for (let essai = 1; essai <= essais; essai++) {
    let jeton = renouvelePar ?? await o.jeton(false);
    renouvelePar = null;
    let r: Response;
    try {
      r = await f(URL_RESPONSES, { method: "POST", headers: { authorization: `Bearer ${jeton}`, "content-type": "application/json", accept: "text/event-stream" }, body: corps, redirect: "error" });
    } catch (e) {
      derniere = new ErreurClaude(`ChatGPT injoignable (${epurer(String((e as Error)?.message ?? e), [jeton]).slice(0, 100)})`, { code: "chatgpt-reseau" });
      if (essai < essais) await attendre((o.attente ?? 2000) * essai);
      continue;
    }
    if (r.status === 401 && !renouvele) {
      renouvele = true;
      renouvelePar = await o.jeton(true);
      essai--; // le renouvellement n'est pas un essai de plus
      continue;
    }
    if (!r.ok) {
      const e = erreurAdmission(r.status, await r.text(), [jeton]);
      if (e.definitive) throw e;
      derniere = e;
      if (essai < essais) await attendre((o.attente ?? 2000) * essai);
      continue;
    }
    if (!r.body) throw new ErreurClaude("réponse de ChatGPT sans flux", { code: "chatgpt-flux" });
    try { return await lireFlux(r.body, o.modele, [jeton]); }
    catch (e) {
      if (e instanceof ErreurClaude && e.definitive) throw e;
      derniere = e instanceof ErreurClaude ? e : new ErreurClaude(`flux de ChatGPT interrompu (${epurer(String((e as Error)?.message ?? e), [jeton]).slice(0, 100)})`, { code: "chatgpt-flux" });
      if (essai < essais) await attendre((o.attente ?? 2000) * essai);
    }
  }
  throw new ErreurClaude(`${derniere?.message ?? "ChatGPT n'a pas répondu"} (après ${essais} essais)`, { code: derniere?.code ?? "chatgpt-indisponible" });
}

export { secretsDe };
