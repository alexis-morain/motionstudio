// Abonnement ChatGPT (lot F7) : OAuth PKCE, validation de l'ID token, renouvellement, révocation, inférence en flux,
// erreurs, branche, CLI, absence des jetons partout où ils n'ont rien à faire. Faux OpenAI : aucun appel réel.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appelerResponses, aLAbonnement, corpsResponses, epurer, listerModeles, lireFlux, oublierDecouverte, urlAutorisation, type Enregistrement,
} from "../src/claude/chatgpt-commun";
import { accueilVu, connecter, deconnecter, jetonActuel } from "../src/claude/chatgpt-flux";
import { chatgptConnecte, stockageFichier } from "../src/claude/chatgpt-fichier";
import { claudeChatgpt, jetonDeEnv, lireConfigChatgpt, testerChatgpt } from "../src/claude/chatgpt";
import { cmdConnecter, cmdDeconnecter, modelesDuCompte } from "../src/claude/chatgpt-cli";
import { ligneDeCout, choisirClaude } from "../src/claude";
import { contientCle } from "../src/claude/garde-cle";
import { etatClaude, coutsDesFilms } from "../src/serveur/listes";
import { complet, fauxOpenAI, jwtLong, sse } from "./aides/chatgpt-faux";
import { mkdirSync } from "node:fs";

const tmp = () => mkdtempSync(join(tmpdir(), "ms-chatgpt-"));
beforeEach(() => oublierDecouverte());
afterEach(() => oublierDecouverte());

async function connecte(r = {}, dossier = tmp()) {
  const faux = await fauxOpenAI(r);
  const stockage = stockageFichier(dossier);
  const res = await connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 });
  return { faux, stockage, dossier, ...res };
}

describe("adresse d'autorisation", () => {
  const base = { redirect: "http://127.0.0.1:1455/auth/callback", state: "s", nonce: "n", challenge: "c", hoteId: "urn:uuid:11111111-1111-4111-8111-111111111111" };
  test("première connexion : client dynamique et nom de l'agent", () => {
    const u = new URL(urlAutorisation({ ...base, clientId: "dynamic_agent_client" }));
    expect(`${u.origin}${u.pathname}`).toBe("https://auth.openai.com/api/accounts/authorize");
    const p = Object.fromEntries(u.searchParams);
    expect(p).toEqual({
      client_id: "dynamic_agent_client", agent_name_hint: "MotionStudio", ext_agent_host_id: base.hoteId, response_type: "code", redirect_uri: base.redirect,
      scope: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct", resource: "https://api.openai.com/v1",
      state: "s", nonce: "n", code_challenge_method: "S256", code_challenge: "c",
    });
  });
  test("reconnexion : client émis, sans nom d'agent, avec les indices", () => {
    const p = new URL(urlAutorisation({ ...base, clientId: "oaiapp_x", idTokenHint: "eyJ.a.b", loginHint: "a@b.fr" })).searchParams;
    expect(p.get("client_id")).toBe("oaiapp_x");
    expect(p.has("agent_name_hint")).toBe(false);
    expect(p.get("id_token_hint")).toBe("eyJ.a.b");
    expect(p.get("login_hint")).toBe("a@b.fr");
  });
});

describe("connexion", () => {
  test("flux complet : paramètres, PKCE, enregistrement, hôte gardé, fichiers 0600", async () => {
    const { faux, stockage, dossier, compte, premiere } = await connecte();
    const u = faux.vus[0].searchParams;
    expect(u.get("client_id")).toBe("dynamic_agent_client");
    expect(u.get("agent_name_hint")).toBe("MotionStudio");
    expect(u.get("ext_agent_host_id")).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
    expect(u.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
    expect(u.get("code_challenge_method")).toBe("S256");
    expect(u.get("state")!.length).toBeGreaterThanOrEqual(20);
    expect(u.get("nonce")!.length).toBeGreaterThanOrEqual(20);
    const echange = faux.appels.find((a) => a.champs.grant_type === "authorization_code")!;
    expect(echange.champs).toMatchObject({ client_id: "oaiapp_test123", grant_type: "authorization_code", resource: "https://api.openai.com/v1" });
    expect(echange.champs.client_secret).toBeUndefined();
    expect(compte).toMatchObject({ client_id: "oaiapp_test123", subject: "user-1", email: "alexis@exemple.fr", ext_agent_host_id: u.get("ext_agent_host_id") });
    expect(compte.jetons!.scopes).toContain("chatgpt.tokens.use.direct");
    expect(premiere).toBe(true);
    expect(await stockage.actif()).toMatchObject({ client_id: "oaiapp_test123" });
    expect(chatgptConnecte(dossier)).toEqual({ connecte: true, email: "alexis@exemple.fr" });
    // fichiers : 0600, dossier 0700, aucun temporaire
    for (const n of readdirSync(dossier)) expect(statSync(join(dossier, n)).mode & 0o777).toBe(0o600);
    expect(statSync(dossier).mode & 0o777).toBe(0o700);
    expect(readdirSync(dossier).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
  test("deuxième connexion : client émis réutilisé, même hôte, indices, pas de nouvel enregistrement", async () => {
    const { faux, stockage } = await connecte();
    const hote = await stockage.hote();
    const r = await connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 });
    const u = faux.vus[1].searchParams;
    expect(u.get("client_id")).toBe("oaiapp_test123");
    expect(u.has("agent_name_hint")).toBe(false);
    expect(u.get("ext_agent_host_id")).toBe(hote);
    expect(u.get("login_hint")).toBe("alexis@exemple.fr");
    expect(u.get("id_token_hint")).toBeTruthy();
    expect(r.compte.client_id).toBe("oaiapp_test123");
  });
  test("code refusé (invalid_grant) à l'enregistrement : nouvel essai avec le client émis, sans nouvel enregistrement", async () => {
    const { faux, compte } = await connecte({ echangesRefuses: 1 });
    expect(faux.vus).toHaveLength(2);
    expect(faux.vus[0].searchParams.get("client_id")).toBe("dynamic_agent_client");
    expect(faux.vus[1].searchParams.get("client_id")).toBe("oaiapp_test123");
    expect(faux.vus[1].searchParams.has("agent_name_hint")).toBe(false);
    expect(faux.vus[1].searchParams.get("state")).not.toBe(faux.vus[0].searchParams.get("state"));
    expect(compte.client_id).toBe("oaiapp_test123");
  });
  test("code refusé deux fois : erreur définitive avec l'explication d'OpenAI, rien d'enregistré", async () => {
    const faux = await fauxOpenAI({ echangesRefuses: 2 });
    const stockage = stockageFichier(tmp());
    const e = await connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 }).catch((x) => x);
    expect(e).toMatchObject({ code: "chatgpt-echange", definitive: true });
    expect(String(e.message)).toContain("Authorization code has expired");
    expect(faux.vus).toHaveLength(2);
    expect(await stockage.actif()).toBeNull();
  });
  test("le port 1455 pris : un autre port, seul le port change", async () => {
    const occupe = createServer(() => {}).listen(0, "127.0.0.1");
    await new Promise((ok) => occupe.once("listening", ok));
    const port = (occupe.address() as { port: number }).port;
    try {
      const faux = await fauxOpenAI();
      await connecter({ stockage: stockageFichier(tmp()), fetch: faux.fetch, ouvrir: faux.navigateur(), port });
      const redirect = new URL(faux.vus[0].searchParams.get("redirect_uri")!);
      expect(redirect.port).not.toBe(String(port));
      expect(redirect.hostname).toBe("127.0.0.1");
      expect(redirect.pathname).toBe("/auth/callback");
    } finally { occupe.close(); }
  });
  test("state faux : refusé, rien n'est échangé ni enregistré", async () => {
    const faux = await fauxOpenAI();
    const stockage = stockageFichier(tmp());
    await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur({ state: "autre" }), port: 0 })).rejects.toMatchObject({ code: "chatgpt-etat", definitive: true });
    expect(faux.jetons.echanges).toBe(0);
    expect(await stockage.actif()).toBeNull();
  });
  test("nonce faux dans l'ID token : refusé, rien d'enregistré", async () => {
    const faux = await fauxOpenAI({ nonceAltere: true });
    const stockage = stockageFichier(tmp());
    await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 })).rejects.toThrow(/nonce/);
    expect(await stockage.actif()).toBeNull();
  });
  for (const [nom, reglage, motif] of [
    ["signature d'une autre clé", { autreCle: true }, /signature/], ["audience d'un autre client", { audience: "oaiapp_autre" }, /audience/],
    ["émetteur inattendu", { issuer: "https://evil.example" }, /émetteur/], ["ID token expiré", { expPasse: true }, /expiré/],
  ] as const) {
    test(`ID token refusé : ${nom}`, async () => {
      const faux = await fauxOpenAI(reglage);
      const stockage = stockageFichier(tmp());
      await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 })).rejects.toThrow(motif);
      expect(await stockage.actif()).toBeNull();
    });
  }
  test("portée de l'abonnement absente : « abonnement non autorisé », rien d'enregistré", async () => {
    const faux = await fauxOpenAI({ scopes: "email openid profile offline_access" });
    const stockage = stockageFichier(tmp());
    const e = await connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 }).catch((x) => x);
    expect(e).toMatchObject({ code: "chatgpt-non-autorise", definitive: true });
    expect(e.message).toMatch(/abonnement ChatGPT non autorisé/);
    expect(await stockage.actif()).toBeNull();
    expect(aLAbonnement(["openid"])).toBe(false);
  });
  test("accès refusé dans le navigateur ; retour sans client_id à l'enregistrement ; client différent à la reconnexion", async () => {
    const faux = await fauxOpenAI();
    const stockage = stockageFichier(tmp());
    await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur({ erreur: "access_denied" }), port: 0 })).rejects.toMatchObject({ code: "chatgpt-refus" });
    await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur({ clientId: "dynamic_agent_client" }), port: 0 })).rejects.toMatchObject({ code: "chatgpt-retour" });
    const { stockage: s2, faux: f2 } = await connecte();
    await expect(connecter({ stockage: s2, fetch: f2.fetch, ouvrir: f2.navigateur({ clientId: "oaiapp_autre" }), port: 0 })).rejects.toMatchObject({ code: "chatgpt-retour" });
  });
  test("reconnexion avec un autre compte : refusée", async () => {
    const { stockage, faux } = await connecte();
    faux.reglage.sub = "user-2";
    await expect(connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 })).rejects.toMatchObject({ code: "chatgpt-compte" });
    expect((await stockage.actif())!.subject).toBe("user-1");
  });
  test("pas de retour du navigateur : délai", async () => {
    const faux = await fauxOpenAI();
    await expect(connecter({ stockage: stockageFichier(tmp()), fetch: faux.fetch, ouvrir: () => {}, port: 0, delaiMs: 60 })).rejects.toMatchObject({ code: "chatgpt-delai" });
  });
  test("message de première connexion : une seule fois", async () => {
    const { stockage } = await connecte();
    expect((await stockage.actif())!.accueil_vu).toBeFalsy();
    await accueilVu(stockage);
    expect((await stockage.actif())!.accueil_vu).toBe(true);
  });
});

describe("renouvellement", () => {
  test("jeton valable : rendu tel quel, aucun appel", async () => {
    const { stockage, faux, compte } = await connecte();
    const avant = faux.appels.length;
    expect(await jetonActuel(stockage, { fetch: faux.fetch })).toBe(compte.jetons!.access_token);
    expect(faux.appels.length).toBe(avant);
  });
  test("près de l'expiration : renouvelé, remplacement complet et atomique", async () => {
    const { stockage, faux, compte } = await connecte();
    const t = await jetonActuel(stockage, { fetch: faux.fetch, maintenant: () => compte.jetons!.expires_at - 60_000 });
    expect(t).not.toBe(compte.jetons!.access_token);
    const refresh = faux.appels.find((a) => a.champs.grant_type === "refresh_token")!;
    expect(refresh.champs).toEqual({ grant_type: "refresh_token", client_id: "oaiapp_test123", refresh_token: compte.jetons!.refresh_token, resource: "https://api.openai.com/v1" });
    const c = (await stockage.actif())!;
    expect(c.jetons!.access_token).toBe(t);
    expect(c.jetons!.refresh_token).not.toBe(compte.jetons!.refresh_token);
    expect(c.jetons!.scopes).toContain("chatgpt.tokens.use.direct");
  });
  test("renouvellements concurrents (processus, ici promesses) : un seul appel, tous le même jeton", async () => {
    const { stockage, faux, compte } = await connecte();
    const maintenant = () => compte.jetons!.expires_at - 10_000;
    const t = await Promise.all(Array.from({ length: 6 }, () => jetonActuel(stockage, { fetch: faux.fetch, maintenant })));
    expect(new Set(t).size).toBe(1);
    expect(faux.jetons.refresh).toBe(1);
  });
  test("deux stockages (deux processus) sur le même dossier : un seul renouvellement", async () => {
    const { dossier, faux, compte } = await connecte();
    const maintenant = () => compte.jetons!.expires_at - 10_000;
    const t = await Promise.all([jetonActuel(stockageFichier(dossier), { fetch: faux.fetch, maintenant }), jetonActuel(stockageFichier(dossier), { fetch: faux.fetch, maintenant })]);
    expect(t[0]).toBe(t[1]);
    expect(faux.jetons.refresh).toBe(1);
  });
  test("verrou périmé d'un processus mort : repris", async () => {
    const dossier = tmp();
    const { faux, compte } = await connecte({}, dossier);
    const v = join(dossier, "verrou");
    writeFileSync(v, "");
    utimesSync(v, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
    await jetonActuel(stockageFichier(dossier), { fetch: faux.fetch, maintenant: () => compte.jetons!.expires_at - 10_000 });
    expect(existsSync(v)).toBe(false);
  });
  test("refresh inutilisable : jetons effacés, client et hôte gardés, message de reconnexion", async () => {
    const { stockage, faux, compte } = await connecte();
    faux.reglage.refresh = [{ statut: 400, erreur: "refresh_token_reused" }];
    const e = await jetonActuel(stockage, { fetch: faux.fetch, maintenant: () => compte.jetons!.expires_at - 10_000 }).catch((x) => x);
    expect(e).toMatchObject({ definitive: true, code: "chatgpt-session" });
    expect(e.message).toMatch(/reconnecte/);
    const c = (await stockage.actif())!;
    expect(c.jetons).toBeNull();
    expect(c.client_id).toBe("oaiapp_test123");
    expect(c.ext_agent_host_id).toBe(compte.ext_agent_host_id);
    expect(chatgptConnecte(join(tmpdir(), "inexistant-ms")).connecte).toBe(false);
  });
  test("panne temporaire (5xx) : rien n'est effacé, erreur non définitive", async () => {
    const { stockage, faux, compte } = await connecte();
    faux.reglage.refresh = [{ statut: 503 }];
    const e = await jetonActuel(stockage, { fetch: faux.fetch, maintenant: () => compte.jetons!.expires_at - 10_000 }).catch((x) => x);
    expect(e).toMatchObject({ definitive: false, code: "chatgpt-reseau" });
    expect((await stockage.actif())!.jetons).not.toBeNull();
  });
  test("pas connecté : erreur claire", async () => {
    await expect(jetonActuel(stockageFichier(tmp()))).rejects.toMatchObject({ code: "chatgpt-session" });
  });
});

describe("déconnexion", () => {
  test("révoque le refresh token, efface les jetons, garde client_id et hôte", async () => {
    const { stockage, faux, compte, dossier } = await connecte();
    const r = await deconnecter({ stockage, fetch: faux.fetch });
    expect(r).toEqual({ revoque: true, avaitCompte: true });
    const rev = faux.appels.find((a) => a.url.endsWith("/oauth/revoke"))!;
    expect(rev.champs).toEqual({ token: compte.jetons!.refresh_token, token_type_hint: "refresh_token", client_id: "oaiapp_test123" });
    const c = (await stockage.actif())!;
    expect(c.jetons).toBeNull();
    expect(c.id_token_indice).toBeUndefined();
    expect(c).toMatchObject({ client_id: "oaiapp_test123", ext_agent_host_id: compte.ext_agent_host_id });
    expect(chatgptConnecte(dossier).connecte).toBe(false);
  });
  test("révocation impossible : jetons effacés quand même, et on le dit", async () => {
    const { stockage, faux } = await connecte();
    faux.reglage.revocation = [503, 503, 503];
    const r = await deconnecter({ stockage, fetch: faux.fetch, attente: 0 });
    expect(r.revoque).toBe(false);
    expect((await stockage.actif())!.jetons).toBeNull();
    expect(faux.jetons.revocations).toBe(3);
  });
  test("rien à déconnecter", async () => {
    expect(await deconnecter({ stockage: stockageFichier(tmp()) })).toEqual({ revoque: true, avaitCompte: false });
  });
});

describe("inférence", () => {
  test("corps de la requête : seulement les champs permis ; images en data URL", async () => {
    const c = corpsResponses({ modele: "gpt-a", prompt: "Bonjour", images: [{ type: "image/png", base64: "AAA=" }] });
    expect(c).toEqual({
      model: "gpt-a", store: false, stream: true,
      input: [{ role: "user", content: [{ type: "input_text", text: "Bonjour" }, { type: "input_image", image_url: "data:image/png;base64,AAA=" }] }],
    });
    for (const interdit of ["max_output_tokens", "temperature", "metadata", "background", "conversation", "previous_response_id", "user", "top_p", "truncation"]) expect(c).not.toHaveProperty(interdit);
    expect(JSON.stringify(c)).not.toContain('"role":"system"');
  });
  test("appel complet : en-têtes, flux assemblé, usage, cache", async () => {
    const faux = await fauxOpenAI({ responses: () => sse(complet("Bonjour, ça va très bien ?")) });
    const r = await appelerResponses({ jeton: async () => "ACCES-1", modele: "gpt-a", prompt: "p", fetch: faux.fetch });
    expect(r).toEqual({ texte: "Bonjour, ça va très bien ?", modele: "gpt-a", jetons: { entree: 60, sortie: 20, cacheLecture: 40 } });
    const a = faux.appels.find((x) => x.url.endsWith("/responses"))!;
    expect(a.entetes.authorization).toBe("Bearer ACCES-1");
    expect(a.methode).toBe("POST");
  });
  for (const taille of [1, 2, 3, 7, 64]) {
    test(`flux SSE coupé tous les ${taille} octet(s), caractères multioctets compris`, async () => {
      const texte = "Écris « là » — 日本語 ✓ ok";
      const r = await lireFlux(sse(complet(texte), taille).body!, "m");
      expect(r.texte).toBe(texte);
    });
  }
  test("flux : sorties lues dans la réponse finale si aucun delta ; \\r\\n ; commentaires", async () => {
    const brut = `: ping\r\n\r\ndata: ${JSON.stringify({ type: "response.completed", response: { model: "m", output: [{ content: [{ type: "output_text", text: "fin" }] }], usage: { input_tokens: 1, output_tokens: 1 } } })}\r\n\r\n`;
    const r = await lireFlux(new Response(brut).body!, "m");
    expect(r.texte).toBe("fin");
  });
  test("flux sans response.completed : erreur", async () => {
    await expect(lireFlux(sse([{ type: "response.output_text.delta", delta: "a" }]).body!, "m")).rejects.toMatchObject({ code: "chatgpt-flux" });
  });
  test("response.failed, response.incomplete et error dans le flux", async () => {
    await expect(lireFlux(sse([{ type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded", message: "x" } } }]).body!, "m")).rejects.toMatchObject({ code: "chatgpt-limite", definitive: true });
    await expect(lireFlux(sse([{ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }]).body!, "m")).rejects.toMatchObject({ code: "chatgpt-incomplet" });
    await expect(lireFlux(sse([{ type: "error", error: { code: "subscription_sharing_unsupported_capability", param: "temperature", message: "non" } }]).body!, "m")).rejects.toMatchObject({ code: "chatgpt-capacite" });
  });
  const echec = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status });
  const essai = (r: () => Response, extra = {}) => fauxOpenAI({ responses: r }).then((f) => appelerResponses({ jeton: async () => "ACCES-SECRET-1234", modele: "m", prompt: "p", fetch: f.fetch, attente: 0, attendre: async () => {}, ...extra }).catch((e) => e));
  test("limite d'usage : définitive, lien chatgpt.com/settings/usage", async () => {
    const e = await essai(() => echec(429, { error: { code: "subscription_sharing_usage_limit_exceeded", message: "limit" } }));
    expect(e).toMatchObject({ definitive: true, code: "chatgpt-limite" });
    expect(e.message).toContain("https://chatgpt.com/settings/usage");
  });
  test("utilisateur non éligible : définitive ; capacité non prise en charge : définitive avec le champ", async () => {
    expect(await essai(() => echec(403, { error: { code: "subscription_sharing_user_not_eligible" } }))).toMatchObject({ definitive: true, code: "chatgpt-non-eligible" });
    const e = await essai(() => echec(400, { error: { code: "subscription_sharing_unsupported_capability", param: "tools[0]", message: "pas d'outil" } }));
    expect(e).toMatchObject({ definitive: true, code: "chatgpt-capacite" });
    expect(e.message).toContain("tools[0]");
  });
  test("usage indisponible (503) : réessai borné puis erreur non définitive ; puis réussite", async () => {
    let n = 0;
    const e = await essai(() => { n++; return echec(503, { error: { code: "subscription_sharing_usage_unavailable", message: "x" } }); });
    expect(n).toBe(3);
    expect(e).toMatchObject({ definitive: false });
    expect(e.message).toMatch(/3 essais/);
    let k = 0;
    const f = await fauxOpenAI({ responses: () => (++k < 2 ? echec(503, { detail: "indisponible" }) : sse(complet("ok"))) });
    expect((await appelerResponses({ jeton: async () => "T", modele: "m", prompt: "p", fetch: f.fetch, attente: 0, attendre: async () => {} })).texte).toBe("ok");
  });
  test("admission {detail} : 401 relance une fois avec un jeton renouvelé, puis définitive ; 403 définitive", async () => {
    let forces = 0; let n = 0;
    const f = await fauxOpenAI({ responses: () => { n++; return echec(401, { detail: "identité refusée" }); } });
    const e = await appelerResponses({ jeton: async (forcer) => { if (forcer) forces++; return "T"; }, modele: "m", prompt: "p", fetch: f.fetch, attente: 0, attendre: async () => {} }).catch((x) => x);
    expect(e).toMatchObject({ definitive: true, code: "chatgpt-session" });
    expect(forces).toBe(1);
    expect(n).toBe(2);
    expect(await essai(() => echec(403, { detail: "région non permise" }))).toMatchObject({ definitive: true, code: "chatgpt-refuse" });
  });
  test("401 puis succès avec le jeton renouvelé", async () => {
    let n = 0;
    const f = await fauxOpenAI({ responses: (_c, a) => (a.entetes.authorization === "Bearer NEUF" ? sse(complet("bon")) : (n++, echec(401, { detail: "expiré" }))) });
    const r = await appelerResponses({ jeton: async (forcer) => (forcer ? "NEUF" : "VIEUX"), modele: "m", prompt: "p", fetch: f.fetch });
    expect(r.texte).toBe("bon");
    expect(n).toBe(1);
  });
  test("liste des modèles : seulement visibility « list », dans l'ordre", async () => {
    const f = await fauxOpenAI();
    expect(await listerModeles("T", f.fetch)).toEqual([{ slug: "gpt-a", display_name: "GPT A" }, { slug: "gpt-b", display_name: "GPT B" }]);
    expect(f.appels[0].entetes.authorization).toBe("Bearer T");
  });
});

describe("branche chatgpt", () => {
  const base = async (reglage = {}) => {
    const faux = await fauxOpenAI({ responses: () => sse(complet('{"fond":"#fff"}')), ...reglage });
    return { faux, claude: claudeChatgpt({}, async () => "ACCES-X", { fetch: faux.fetch, attente: 0, attendre: async () => {} }) };
  };
  const CHARTE = { titre: "Atelier", brief: "Du bois" };
  test("modèle par défaut : le premier listé, pour les deux niveaux ; coût 0, fournisseur dit « compris dans l'abonnement »", async () => {
    const { faux, claude } = await base();
    const r = await claude.appeler("charte", CHARTE);
    expect(JSON.parse(faux.appels.find((a) => a.url.endsWith("/responses"))!.corps).model).toBe("gpt-a");
    expect(r).toMatchObject({ texte: '{"fond":"#fff"}', cout: 0, coutConnu: true, fournisseur: "Abonnement ChatGPT (compris dans l'abonnement)" });
    expect(claude.branche).toBe("chatgpt");
    expect(faux.appels.filter((a) => a.url.endsWith("/models")).length).toBe(1);
  });
  test("modèles choisis par niveau et par route", async () => {
    const faux = await fauxOpenAI({ responses: () => sse(complet("{}")) });
    const c = claudeChatgpt({ standard: "std", fort: "frt", parRoute: { charte: "special" } }, async () => "T", { fetch: faux.fetch });
    await c.appeler("charte", CHARTE);
    const lus = () => faux.appels.filter((a) => a.url.endsWith("/responses")).map((a) => JSON.parse(a.corps).model);
    expect(lus()).toEqual(["special"]);
    expect(lireConfigChatgpt({ MS_MODELE_STANDARD: "a", MS_MODELE_FORT: "b", MS_MODELE_CHARTE: "c" })).toEqual({ standard: "a", fort: "b", parRoute: { charte: "c" } });
  });
  test("images jointes pour les routes à images ; vision acceptée", async () => {
    const faux = await fauxOpenAI({ responses: () => sse(complet("{}")) });
    const c = claudeChatgpt({ standard: "m" }, async () => "T", { fetch: faux.fetch, images: () => [{ type: "image/png", base64: "AAA=" }] });
    await c.appeler("relecture", { images: [{ format: "16:9", part: 0.6, chemin: "x.png" }], intention: "i" } as never);
    const corps = JSON.parse(faux.appels.find((a) => a.url.endsWith("/responses"))!.corps);
    expect(corps.input[0].content[1]).toEqual({ type: "input_image", image_url: "data:image/png;base64,AAA=" });
    expect((await c.capacites!("relecture")).statut).toBe("ok");
  });
  test("coût noté 0 et compté comme indicatif dans coutsDesFilms", async () => {
    const { claude } = await base();
    const l = ligneDeCout("charte", "x", await claude.appeler("charte", CHARTE));
    expect(l).toMatchObject({ cout: 0, fournisseur: "Abonnement ChatGPT (compris dans l'abonnement)" });
    const racine = tmp();
    mkdirSync(join(racine, "demo"));
    writeFileSync(join(racine, "demo", "couts.json"), JSON.stringify({ postes: [{ ...l, date: "2026-12-22T10:00:00Z" }, { date: "2026-12-22T10:00:00Z", quoi: "b", poste: "claude", fournisseur: "OpenAI (clé personnelle)", cout: 0.02, devise: "USD" }] }));
    expect(coutsDesFilms(racine).films[0]).toMatchObject({ total: { USD: 0.02 }, claude: { USD: 0 } });
  });
  test("tester la connexion : un appel minuscule", async () => {
    const faux = await fauxOpenAI({ responses: () => sse(complet("ok")) });
    const r = await testerChatgpt({}, async () => "T", { fetch: faux.fetch });
    expect(r).toMatchObject({ texte: "ok", modele: "gpt-a", cout: 0, connu: true });
  });
  test("choisirClaude : MS_CLAUDE=chatgpt", () => {
    expect(choisirClaude(undefined, { MS_CLAUDE: "chatgpt", MS_CHATGPT_DOSSIER: tmp() }).branche).toBe("chatgpt");
  });
  test("pont de l'app : le jeton vient du processus principal, adresse locale seulement", async () => {
    const vus: { url: string; entetes: Record<string, string> }[] = [];
    const f = (async (url: string, init: RequestInit) => { vus.push({ url, entetes: init.headers as Record<string, string> }); return Response.json({ access_token: "DU-PONT" }); }) as unknown as typeof fetch;
    const jeton = jetonDeEnv({ MS_CHATGPT_PONT: "1", MS_BUREAU: "http://127.0.0.1:5555", MS_BUREAU_JETON: "secret-pont" }, f);
    expect(await jeton()).toBe("DU-PONT");
    await jeton(true);
    expect(vus[0]).toMatchObject({ url: "http://127.0.0.1:5555/chatgpt/jeton", entetes: { "x-ms-bureau": "secret-pont" } });
    expect(vus[1].url).toBe("http://127.0.0.1:5555/chatgpt/jeton?rejete=1");
    expect(() => jetonDeEnv({ MS_CHATGPT_PONT: "1", MS_BUREAU: "http://evil.example", MS_BUREAU_JETON: "x" }, f)).toThrow(/non locale/);
  });
  test("etatClaude : prêt quand un compte est connecté", () => {
    expect(etatClaude({ MS_CLAUDE: "chatgpt" }, false)).toMatchObject({ pret: false, branche: "chatgpt" });
    expect(etatClaude({ MS_CLAUDE: "chatgpt" }, false, { connecte: true, email: "a@b.fr" }).pret).toBe(true);
    expect(etatClaude({ MS_CLAUDE: "chatgpt", MS_CHATGPT_PONT: "1" }, false).pret).toBe(true);
  });
});

describe("aucun jeton hors du fichier du compte", () => {
  test("messages d'erreur, lignes de coût, journaux : jamais le jeton, quoi qu'en dise l'API", async () => {
    const SECRET = jwtLong("secret-acces");
    const REFRESH = "rt_secret_" + "z".repeat(40);
    const echos = [
      { error: { code: "x", message: `jeton ${SECRET} refusé` } }, { detail: `Bearer ${SECRET} invalide, ${REFRESH}` },
      { error: { code: "subscription_sharing_unsupported_capability", param: SECRET, message: SECRET } },
    ];
    for (const corps of echos) for (const status of [400, 401, 403, 429, 503]) {
      const f = await fauxOpenAI({ responses: () => new Response(JSON.stringify(corps), { status }) });
      const e = await appelerResponses({ jeton: async () => SECRET, modele: "m", prompt: "p", fetch: f.fetch, attente: 0, attendre: async () => {} }).catch((x) => x);
      expect(String(e.message)).not.toContain(SECRET);
      expect(String(e.message)).not.toContain(REFRESH);
      expect(String(e.message)).not.toMatch(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./);
    }
    expect(epurer(`a ${SECRET} b`, [REFRESH])).toBe("a [jeton] b");
  }, 60_000);
  test("une session complète n'écrit aucun jeton dans le journal, le film, projet.json ni couts.json", async () => {
    const journal: string[] = [];
    const dossierFilm = tmp();
    const dossier = tmp();
    const faux = await fauxOpenAI({ responses: () => sse(complet("{}")) });
    const stockage = stockageFichier(dossier);
    const { compte } = await connecter({ stockage, fetch: faux.fetch, ouvrir: faux.navigateur(), port: 0 });
    const c = claudeChatgpt({ standard: "m" }, (r) => jetonActuel(stockage, { fetch: faux.fetch, rejete: r }), { fetch: faux.fetch });
    const l = ligneDeCout("charte", "x", await c.appeler("charte", { titre: "A", brief: "" }));
    writeFileSync(join(dossierFilm, "couts.json"), JSON.stringify({ postes: [{ ...l, date: "2026-12-22" }] }));
    writeFileSync(join(dossierFilm, "projet.json"), JSON.stringify({ claude: "chatgpt" }));
    const sortieCli: string[] = [];
    await cmdConnecter({ MS_CHATGPT_DOSSIER: tmp() }, { fetch: faux.fetch, ouvrir: faux.navigateur(), ecrire: (m) => sortieCli.push(m), port: 0 });
    journal.push(...sortieCli);
    const secrets = [compte.jetons!.access_token, compte.jetons!.refresh_token, compte.jetons!.id_token];
    for (const n of ["couts.json", "projet.json"]) for (const s of secrets) expect(readFileSync(join(dossierFilm, n), "utf8")).not.toContain(s);
    for (const s of secrets) expect(journal.join("\n")).not.toContain(s);
    // l'adresse d'autorisation affichée coupe l'indice d'ID token
    expect(journal.join("\n")).not.toMatch(/id_token_hint=eyJ/);
  });
  test("la garde « jamais vers le service » reconnaît un JWT long, pas un texte ni un exemple court", () => {
    expect(contientCle(jwtLong("a"))).toBe(true);
    expect(contientCle(`Authorization: Bearer ${jwtLong("b")}`)).toBe(true);
    expect(contientCle("Un JWT ressemble à eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc : trois morceaux")).toBe(false);
    expect(contientCle("brief normal ".repeat(40))).toBe(false);
    expect(contientCle("eyJ".repeat(100))).toBe(false);
  });
});

describe("CLI", () => {
  test("ms connecter chatgpt : compte affiché, message d'usage à la première connexion seulement ; ms deconnecter", async () => {
    const dossier = tmp();
    const faux = await fauxOpenAI();
    const env = { MS_CHATGPT_DOSSIER: dossier };
    const sortie: string[] = [];
    expect(await cmdConnecter(env, { fetch: faux.fetch, ouvrir: faux.navigateur(), ecrire: (m) => sortie.push(m), port: 0 })).toBe(0);
    expect(sortie.join("\n")).toContain("alexis@exemple.fr");
    expect(sortie.join("\n")).toContain("Abonnement ChatGPT utilisé ; gérer l'usage : https://chatgpt.com/settings/usage");
    sortie.length = 0;
    await cmdConnecter(env, { fetch: faux.fetch, ouvrir: faux.navigateur(), ecrire: (m) => sortie.push(m), port: 0 });
    expect(sortie.join("\n")).not.toContain("Abonnement ChatGPT utilisé");
    const liste = (await modelesDuCompte(env, { fetch: faux.fetch })).join("\n");
    expect(liste).toContain("gpt-a (GPT A)");
    expect(liste).not.toContain("gpt-cache");
    sortie.length = 0;
    expect(await cmdDeconnecter(env, { fetch: faux.fetch, ecrire: (m) => sortie.push(m) })).toBe(0);
    expect(sortie.join("\n")).toContain("révoquée");
    expect(chatgptConnecte(dossier).connecte).toBe(false);
    expect((await modelesDuCompte(env, { fetch: faux.fetch })).join("")).toContain("pas connecté");
    sortie.length = 0;
    expect(await cmdConnecter(env, { fetch: faux.fetch, ouvrir: faux.navigateur({ erreur: "access_denied" }), ecrire: (m) => sortie.push(m), port: 0 })).toBe(1);
    expect(sortie.join("\n")).toMatch(/échec/);
  });
});
