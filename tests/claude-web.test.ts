// Lot W7 : Claude dans le studio web, sans disque ni process.env. Branches « Worker » (mode crédits) et « clé du
// client » (appel direct d'Anthropic depuis la page, 11.5), coffre de la clé (chiffrée, jamais envoyée au service),
// CORS des routes Claude du service. Aucun appel réel : fetch simulés, D1 simulé.
import { describe, expect, test } from "bun:test";
import { creerClaudeWorker, ErreurCleVersService, verifierSansCle } from "../src/claude/worker-commun";
import { creerClaudeCle, URL_ANTHROPIC_PERMISE } from "../src/claude/cle-commun";
import { baseMemoire, coffreCle, formatCle } from "../src/web/cle-anthropic";
import { construirePrompt } from "../src/prompts";
import { creerService } from "../service/src/index";
import type { Env } from "../service/src/config";
import { d1Simule } from "./aides/d1-bun";

const CHARTE = { titre: "Menuiserie Dubois", brief: "artisan à Tours" };
const CLE = "sk-ant-api03-" + "x".repeat(95);
const reponseMessages = (texte: string) => new Response(JSON.stringify({ model: "claude-sonnet-5-5", content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 });

describe("branche Worker du navigateur", () => {
  test("envoie route, données et images fournies ; jamais de prompt ni de clé", async () => {
    const vus: { url: string; init: RequestInit }[] = [];
    const c = creerClaudeWorker({
      url: "http://service.test/", jeton: "session-1",
      images: async () => [{ type: "image/png", base64: "AAAA" }],
      fetch: (async (url: string, init: RequestInit) => { vus.push({ url, init }); return Response.json({ texte: "{}", modele: "claude-sonnet-5-5", jetons: { entree: 1, sortie: 2 }, cout: 0.01, credits: { debites: 1, solde: 9 } }); }) as typeof fetch,
    });
    const r = await c.appeler("relecture", { images: [{ format: "16:9", part: 0.2, chemin: "libres/.essais/a.png" }], intention: "x" });
    expect(r.credits).toEqual({ debites: 1, solde: 9 });
    expect(vus[0].url).toBe("http://service.test/v1/claude/relecture");
    const corps = JSON.parse(String(vus[0].init.body));
    expect(corps.images).toEqual([{ type: "image/png", base64: "AAAA" }]);
    expect(corps.donnees.images[0].chemin).toBe("image-1");
    expect(JSON.stringify(corps)).not.toContain("prompt");
    expect(Object.keys(vus[0].init.headers as Record<string, string>).map((k) => k.toLowerCase())).not.toContain("x-api-key");
  });

  test("refuse d'envoyer une requête qui porte une clé Anthropic (en-tête ou corps)", async () => {
    expect(() => verifierSansCle({ "content-type": "application/json" }, `{"brief":"ma clé ${CLE}"}`)).toThrow(ErreurCleVersService);
    expect(() => verifierSansCle({}, `{"brief":"${CLE.toUpperCase()}"}`)).toThrow(ErreurCleVersService);
    expect(() => verifierSansCle({ "x-api-key": "abc" }, "{}")).toThrow(ErreurCleVersService);
    expect(() => verifierSansCle({ authorization: "Bearer session" }, "{}")).not.toThrow();
    let appels = 0;
    const c = creerClaudeWorker({ url: "http://service.test", jeton: "s", fetch: (async () => { appels++; return Response.json({}); }) as unknown as typeof fetch });
    await expect(c.appeler("charte", { titre: "x", brief: `colle ici ${CLE}` })).rejects.toThrow(/clé Anthropic/);
    expect(appels).toBe(0);
  });

  test("détection d'une clé : casse ignorée, caractères invisibles retirés, longueur d'une vraie clé", async () => {
    const { contientCle, fichierAvecCle } = await import("../src/claude/garde-cle");
    expect(contientCle(CLE)).toBe(true);
    expect(contientCle(CLE.toUpperCase())).toBe(true);
    expect(contientCle(`brief ${CLE.slice(0, 20)}\u200b${CLE.slice(20, 60)}\u2060${CLE.slice(60)} fin`)).toBe(true);
    expect(contientCle("sk-ant-123456")).toBe(false);
    expect(contientCle("une clé de la forme sk-ant-api03-… se colle dans les réglages")).toBe(false);
    expect(await fichierAvecCle("projet.json", new Blob([JSON.stringify({ brief: CLE })]))).toBe(true);
    expect(await fichierAvecCle("voix/01.wav", new Blob([CLE]))).toBe(false);
  });

  test("fetch gardé : toute requête vers l'origine du service est vérifiée, les autres passent", async () => {
    const { fetchGarde } = await import("../src/claude/garde-cle");
    const parties: string[] = [];
    const f = fetchGarde((async (u: string) => { parties.push(String(u)); return new Response("ok"); }) as unknown as typeof fetch, () => "http://service.test");
    await f("http://service.test/v1/voix", { method: "POST", body: JSON.stringify({ texte: "bonjour" }) });
    await expect(f("http://service.test/v1/voix", { method: "POST", body: JSON.stringify({ texte: CLE }) })).rejects.toThrow(/clé Anthropic/);
    await expect(f("http://service.test/v1/projets/p/fichiers/projet.json", { method: "PUT", body: new Blob([CLE]) })).rejects.toThrow(/clé Anthropic/);
    await expect(f("http://service.test/v1/compte", { headers: { "X-Api-Key": "abc" } })).rejects.toThrow(/x-api-key/);
    await f("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": CLE }, body: "{}" });
    expect(parties).toEqual(["http://service.test/v1/voix", "https://api.anthropic.com/v1/messages"]);
  });

  test("sans session : erreur définitive, aucun envoi", async () => {
    const c = creerClaudeWorker({ url: "http://service.test", jeton: "", fetch: (async () => { throw new Error("pas d'appel"); }) as unknown as typeof fetch });
    await expect(c.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "session" });
  });
});

describe("branche clé du client, dans la page", () => {
  test("appel direct d'Anthropic avec l'en-tête du navigateur, prompt construit sur place", async () => {
    const vus: { url: string; init: RequestInit }[] = [];
    const c = creerClaudeCle({ cle: async () => CLE, navigateur: true, fetch: (async (url: string, init: RequestInit) => { vus.push({ url, init }); return reponseMessages('{"ok":true}'); }) as typeof fetch });
    const r = await c.appeler("charte", CHARTE);
    expect(r.texte).toBe('{"ok":true}');
    expect(r.fournisseur).toBe("API Anthropic (clé personnelle)");
    expect(vus[0].url).toBe("https://api.anthropic.com/v1/messages");
    const h = vus[0].init.headers as Record<string, string>;
    expect(h["x-api-key"]).toBe(CLE);
    expect(h["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(JSON.parse(String(vus[0].init.body)).messages[0].content.at(-1).text).toBe(construirePrompt("charte", CHARTE, "jointes"));
  });

  test("adresse d'Anthropic : la vraie, ou une boucle locale (faux Anthropic des essais) ; rien d'autre", () => {
    expect(URL_ANTHROPIC_PERMISE("https://api.anthropic.com/v1/messages")).toBe(true);
    // Boucle locale : seulement hors version publique (drapeau d'essai), jamais par défaut.
    expect(URL_ANTHROPIC_PERMISE("http://127.0.0.1:8788/v1/messages")).toBe(false);
    expect(URL_ANTHROPIC_PERMISE("http://localhost:8788/v1/messages")).toBe(false);
    expect(() => creerClaudeCle({ cle: CLE, url: "http://127.0.0.1:8788/v1/messages" })).toThrow(/adresse/);
    expect(URL_ANTHROPIC_PERMISE("http://127.0.0.1:8788/v1/messages", true)).toBe(true);
    expect(URL_ANTHROPIC_PERMISE("http://localhost:8788/v1/messages", true)).toBe(true);
    expect(URL_ANTHROPIC_PERMISE("https://evil.test/v1/messages", true)).toBe(false);
    expect(URL_ANTHROPIC_PERMISE("https://service.motionstudio.morain.fr/v1/messages")).toBe(false);
    expect(URL_ANTHROPIC_PERMISE("https://evil.test/v1/messages")).toBe(false);
    expect(() => creerClaudeCle({ cle: CLE, url: "https://evil.test/v1/messages" })).toThrow(/adresse/);
  });

  test("sans clé : erreur définitive « cle-absente »", async () => {
    const c = creerClaudeCle({ cle: async () => null, navigateur: true });
    await expect(c.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "cle-absente" });
  });
});

describe("coffre de la clé (IndexedDB, AES-GCM non exportable)", () => {
  test("gardée chiffrée : la base ne contient pas la clé en clair, la clé AES n'est pas exportable", async () => {
    const base = baseMemoire();
    const coffre = coffreCle(base);
    expect(await coffre.etat()).toBe("aucune");
    await coffre.enregistrer(CLE, { session: false });
    expect(await coffre.etat()).toBe("gardee");
    expect(await coffre.lire()).toBe(CLE);
    const brut = base.valeurs();
    expect(JSON.stringify(brut, (_k, v) => (v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? Array.from(new Uint8Array(v as ArrayBuffer)) : v))).not.toContain("sk-ant");
    const aes = brut.get("aes") as CryptoKey;
    expect(aes.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", aes)).rejects.toThrow();
    // Un autre onglet (nouveau coffre sur la même base) la relit.
    expect(await coffreCle(base).lire()).toBe(CLE);
  });

  test("« pour cette session seulement » : en mémoire, rien dans la base", async () => {
    const base = baseMemoire();
    const coffre = coffreCle(base);
    await coffre.enregistrer(CLE, { session: true });
    expect(await coffre.etat()).toBe("session");
    expect(await coffre.lire()).toBe(CLE);
    expect(base.valeurs().size).toBe(0);
    expect(await coffreCle(base).lire()).toBeNull();
  });

  test("oublier efface tout ; une clé mal formée est refusée", async () => {
    const base = baseMemoire();
    const coffre = coffreCle(base);
    await coffre.enregistrer(CLE, { session: false });
    await coffre.oublier();
    expect(await coffre.lire()).toBeNull();
    expect(base.valeurs().size).toBe(0);
    expect(formatCle(" " + CLE + "\n")).toBe(CLE);
    expect(() => formatCle("bonjour")).toThrow();
    await expect(coffre.enregistrer("pas-une-cle", { session: false })).rejects.toThrow();
  });
});

describe("service : CORS des routes Claude pour le studio web", () => {
  test("origine permise : préflight accepté, réponse avec access-control-allow-origin ; autre origine : rien", async () => {
    const db = d1Simule();
    const env: Env = { DB: db, ENV: "local", STUDIO_ORIGINES: "http://127.0.0.1:4320" };
    const s = creerService((async () => reponseMessages("{}")) as unknown as typeof fetch);
    const pre = await s.fetch(new Request("http://svc/v1/claude/charte", { method: "OPTIONS", headers: { origin: "http://127.0.0.1:4320", "access-control-request-method": "POST" } }), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:4320");
    expect(pre.headers.get("access-control-allow-methods")).toContain("POST");
    const sansSession = await s.fetch(new Request("http://svc/v1/claude/charte", { method: "POST", body: "{}", headers: { origin: "http://127.0.0.1:4320" } }), env);
    expect(sansSession.status).toBe(401);
    expect(sansSession.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:4320");
    const compte = await s.fetch(new Request("http://svc/v1/compte", { headers: { origin: "http://127.0.0.1:4320" } }), env);
    expect(compte.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:4320");
    const lien = await s.fetch(new Request("http://svc/v1/connexion", { method: "POST", body: JSON.stringify({ email: "x@exemple.fr" }), headers: { origin: "http://127.0.0.1:4320" } }), env);
    expect(lien.status).toBe(200);
    expect(lien.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:4320");
    const autre = await s.fetch(new Request("http://svc/v1/claude/charte", { method: "OPTIONS", headers: { origin: "https://evil.test" } }), env);
    expect(autre.status).toBe(403);
    expect(autre.headers.get("access-control-allow-origin")).toBeNull();
  });
});
