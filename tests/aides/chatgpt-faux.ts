// Faux OpenAI pour les tests de l'abonnement ChatGPT : découverte, JWKS, endpoint de jetons, révocation, modèles et
// Responses en flux. Aucun appel réseau réel : tout passe par le `fetch` donné aux fonctions testées. Le « navigateur »
// suit l'adresse d'autorisation et rappelle l'écouteur de la boucle locale, qui, lui, est réel.
import { b64u } from "../../src/claude/chatgpt-commun";

const enc = new TextEncoder();
export const EMETTEUR = "https://auth.openai.com";
export type Appel = { url: string; methode: string; entetes: Record<string, string>; corps: string; champs: Record<string, string> };

export async function creerCle(kid = "k1") {
  const paire = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", paire.publicKey)), kid, alg: "RS256", use: "sig" };
  return { privee: paire.privateKey, jwk };
}
export async function signer(privee: CryptoKey, charge: Record<string, unknown>, kid = "k1", alg = "RS256"): Promise<string> {
  const e = b64u(enc.encode(JSON.stringify({ alg, kid, typ: "JWT" })));
  const p = b64u(enc.encode(JSON.stringify(charge)));
  return `${e}.${p}.${b64u(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privee, enc.encode(`${e}.${p}`))))}`;
}
// Faux JWT d'accès, long comme les vrais (métadonnées chiffrées).
export const jwtLong = (nom: string) => `eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.${b64u(enc.encode(JSON.stringify({ sub: nom, aud: "https://api.openai.com/v1", meta: "x".repeat(500) })))}.${b64u(enc.encode("signature-" + nom + "-".repeat(60) + "z".repeat(60)))}`;

export type Reglage = {
  clientEmis: string; sub: string; email: string;
  scopes: string; // accordés par l'endpoint de jetons
  nonceAltere?: boolean; audience?: string; issuer?: string; expPasse?: boolean; autreCle?: boolean;
  refresh?: { statut: number; erreur?: string }[]; // réponses scriptées du refresh, puis normal
  revocation?: number[]; // statuts scriptés de la révocation
  echangesRefuses?: number; // nombre d'échanges de code refusés d'abord (invalid_grant avec explication)
  modeles?: unknown;
  responses?: (corps: Record<string, unknown>, appel: Appel) => Response | Promise<Response>;
};

export async function fauxOpenAI(r0: Partial<Reglage> = {}) {
  const cle = await creerCle();
  const autre = await creerCle("k1");
  const r: Reglage = {
    clientEmis: "oaiapp_test123", sub: "user-1", email: "alexis@exemple.fr",
    scopes: "chatgpt.tokens.use.direct email offline_access openid profile resource.invoke", ...r0,
  };
  const appels: Appel[] = [];
  let compteur = 0;
  let noncePris = "";
  const jetons = { echanges: 0, refresh: 0, revocations: 0 };
  const reponseJeton = async (clientId: string, scope: string) => {
    compteur++;
    const maintenant = Math.floor(Date.now() / 1000);
    const id = await signer((r.autreCle ? autre : cle).privee, {
      iss: r.issuer ?? EMETTEUR, aud: r.audience ?? clientId, sub: r.sub, email: r.email, exp: maintenant + (r.expPasse ? -3600 : 3600), iat: maintenant,
      nonce: r.nonceAltere ? "autre-nonce" : noncePris,
    });
    return Response.json({ access_token: jwtLong(`acces-${compteur}`), refresh_token: `rt_${compteur}_${"r".repeat(40)}`, id_token: id, token_type: "Bearer", expires_in: 3600, scope });
  };
  const fetchFaux = (async (entree: string | URL | Request, init?: RequestInit) => {
    const url = String(entree);
    const champs: Record<string, string> = {};
    const corps = typeof init?.body === "string" ? init.body : "";
    if ((init?.headers as Record<string, string> | undefined)?.["content-type"]?.includes("x-www-form-urlencoded")) for (const [k, v] of new URLSearchParams(corps)) champs[k] = v;
    const entetes = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const appel: Appel = { url, methode: init?.method ?? "GET", entetes, corps, champs };
    appels.push(appel);
    if (url === "https://auth.openai.com/.well-known/openid-configuration") return Response.json({ issuer: EMETTEUR, jwks_uri: "https://auth.openai.com/.well-known/jwks.json", revocation_endpoint: "https://auth.openai.com/api/accounts/oauth/revoke" });
    if (url === "https://auth.openai.com/.well-known/jwks.json") return Response.json({ keys: [cle.jwk] });
    if (url === "https://auth.openai.com/api/accounts/oauth/token") {
      if (champs.grant_type === "authorization_code") {
        jetons.echanges++;
        if ((r.echangesRefuses ?? 0) > 0) { r.echangesRefuses!--; return Response.json({ error: "invalid_grant", error_description: "Authorization code has expired" }, { status: 400 }); }
        const attendu = codes.get(champs.code);
        if (!attendu) return Response.json({ error: "invalid_grant" }, { status: 400 });
        const defi = b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(champs.code_verifier))));
        if (defi !== attendu.challenge || champs.redirect_uri !== attendu.redirect || champs.client_id !== attendu.clientId || champs.resource !== "https://api.openai.com/v1") return Response.json({ error: "invalid_grant" }, { status: 400 });
        noncePris = attendu.nonce;
        return reponseJeton(champs.client_id, r.scopes);
      }
      jetons.refresh++;
      const s = r.refresh?.shift();
      if (s) return Response.json(s.erreur ? { error: s.erreur } : {}, { status: s.statut });
      return reponseJeton(champs.client_id, r.scopes);
    }
    if (url === "https://auth.openai.com/api/accounts/oauth/revoke") { jetons.revocations++; return new Response("", { status: r.revocation?.shift() ?? 200 }); }
    if (url === "https://api.openai.com/v1/models") return Response.json(r.modeles ?? { models: [
      { slug: "gpt-cache", display_name: "Caché", visibility: "hide" }, { slug: "gpt-a", display_name: "GPT A", visibility: "list" }, { slug: "gpt-b", display_name: "GPT B", visibility: "list" } ] });
    if (url === "https://api.openai.com/v1/responses") {
      if (!r.responses) return new Response("pas de réponse prévue", { status: 500 });
      return r.responses(JSON.parse(corps), appel);
    }
    return new Response("inconnu : " + url, { status: 404 });
  }) as unknown as typeof fetch;

  const codes = new Map<string, { challenge: string; redirect: string; clientId: string; nonce: string }>();
  const vus: URL[] = [];
  /** Le « navigateur » : suit l'adresse d'autorisation, rappelle la boucle locale. `retour` change ce qui revient. */
  const navigateur = (retour: { state?: string; erreur?: string; clientId?: string; sansCode?: boolean } = {}) => async (adresse: string) => {
    const u = new URL(adresse);
    vus.push(u);
    const p = u.searchParams;
    const code = `code-${vus.length}`;
    const clientId = p.get("client_id") === "dynamic_agent_client" ? r.clientEmis : p.get("client_id")!;
    codes.set(code, { challenge: p.get("code_challenge")!, redirect: p.get("redirect_uri")!, clientId, nonce: p.get("nonce")! });
    const cb = new URL(p.get("redirect_uri")!);
    cb.searchParams.set("state", retour.state ?? p.get("state")!);
    if (retour.erreur) cb.searchParams.set("error", retour.erreur);
    else if (!retour.sansCode) cb.searchParams.set("code", code);
    if (p.get("client_id") === "dynamic_agent_client" || retour.clientId) cb.searchParams.set("client_id", retour.clientId ?? r.clientEmis);
    // appel réel vers l'écouteur local, hors du fetch simulé
    setTimeout(() => { void fetch(cb.toString()).catch(() => {}); }, 5);
  };
  return { fetch: fetchFaux, appels, jetons, navigateur, vus, cle, reglage: r };
}

/** Flux SSE d'une réponse, coupé en morceaux de `taille` octets (1 : le pire cas). */
export function sse(evenements: unknown[], taille = 0, entetes: HeadersInit = { "content-type": "text/event-stream" }): Response {
  const octets = enc.encode(evenements.map((e) => `event: ${(e as { type?: string }).type ?? "message"}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  const morceaux: Uint8Array[] = [];
  if (!taille) morceaux.push(octets); else for (let i = 0; i < octets.length; i += taille) morceaux.push(octets.slice(i, i + taille));
  return new Response(new ReadableStream({ start(c) { for (const m of morceaux) c.enqueue(m); c.close(); } }), { status: 200, headers: entetes });
}
export const complet = (texte: string, usage: Record<string, unknown> = { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 40 } }, modele = "gpt-a") => [
  { type: "response.created", response: { id: "r1" } },
  ...texte.match(/[\s\S]{1,5}/g)!.map((delta) => ({ type: "response.output_text.delta", delta })),
  { type: "response.completed", response: { id: "r1", model: modele, usage } },
];
