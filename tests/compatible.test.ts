// Client Chat Completions (lot F1) : corps de requête exact par fournisseur, images, JSON, erreurs, réessais, garde d'origine.
import { describe, expect, test } from "bun:test";
import { appelerChat } from "../src/claude/compatible";
import { CATALOGUE, fournisseurDe, profilDe } from "../src/claude/fournisseurs";
import { ErreurClaude } from "../src/claude/types";

type Vu = { url: string; init: RequestInit };
const rep = (message: unknown, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ id: "c1", model: "m-exact", choices: [{ index: 0, message: { role: "assistant", content: message }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 20 }, ...extra }), { status: 200 });
const erreur = (status: number, message: string, type = "") => new Response(JSON.stringify({ error: { message, type } }), { status });
const faux = (reponses: Response[], vus: Vu[] = []): typeof fetch => (async (url: string, init: RequestInit) => {
  vus.push({ url, init });
  const r = reponses.shift();
  if (!r) throw new Error("trop d'appels");
  return r;
}) as unknown as typeof fetch;
const corps = (v: Vu) => JSON.parse(String(v.init.body));
const entetes = (v: Vu) => Object.fromEntries(Object.entries(v.init.headers as Record<string, string>).map(([k, x]) => [k.toLowerCase(), x]));
const f = (id: string) => fournisseurDe(id)!;
const base = { prompt: "Bonjour", maxJetons: 1500, attente: 0 };

describe("corps de requête", () => {
  test("OpenAI : max_completion_tokens (plafond + 4 000), json_object, authorization", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("openai"), cle: "k-openai", modele: "gpt-6.2-sol", json: true, profil: profilDe(f("openai"), "gpt-6.2-sol"), fetch: faux([rep("ok")], vus) });
    expect(vus[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(vus[0].init.method).toBe("POST");
    expect(corps(vus[0])).toEqual({ model: "gpt-6.2-sol", messages: [{ role: "user", content: "Bonjour" }], max_completion_tokens: 5500, response_format: { type: "json_object" } });
    expect(entetes(vus[0])).toEqual({ authorization: "Bearer k-openai", "content-type": "application/json" });
  });
  test("Groq : max_completion_tokens, borné par la sortie max du modèle", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, maxJetons: 16000, fournisseur: f("groq"), cle: "g", modele: "openai/gpt-oss-20b", profil: { sortieMax: 18000 }, fetch: faux([rep("ok")], vus) });
    expect(vus[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(corps(vus[0]).max_completion_tokens).toBe(18000);
    expect(corps(vus[0])).not.toHaveProperty("response_format");
  });
  for (const id of ["mistral", "gemini", "deepseek", "together", "fireworks", "openrouter"]) {
    test(`${id} : max_tokens, pas de x-stainless`, async () => {
      const vus: Vu[] = [];
      await appelerChat({ ...base, fournisseur: f(id), cle: "k", modele: "m", json: true, profil: {}, fetch: faux([rep("ok")], vus) });
      expect(vus[0].url).toBe(`${f(id).urlBase}/chat/completions`);
      expect(corps(vus[0])).toEqual({ model: "m", messages: [{ role: "user", content: "Bonjour" }], max_tokens: 1500, response_format: { type: "json_object" } });
      expect(Object.keys(entetes(vus[0])).some((k) => k.startsWith("x-stainless"))).toBe(false);
    });
  }
  test("OpenRouter : HTTP-Referer et X-Title au nom du produit, ailleurs non", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("openrouter"), cle: "k", modele: "a/b", fetch: faux([rep("ok"), rep("ok")], vus) });
    await appelerChat({ ...base, fournisseur: f("mistral"), cle: "k", modele: "m", fetch: faux([rep("ok")], vus) });
    expect(entetes(vus[0])["http-referer"]).toBe("https://motionstudio.morain.fr");
    expect(entetes(vus[0])["x-title"]).toBe("MotionStudio");
    expect(entetes(vus[1])["http-referer"]).toBeUndefined();
  });
  test("JSON : pas de response_format si le profil dit « aucun » ou si la route n'est pas JSON", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("mistral"), cle: "k", modele: "m", json: true, profil: { json: "aucun" }, fetch: faux([rep("ok")], vus) });
    await appelerChat({ ...base, fournisseur: f("mistral"), cle: "k", modele: "m", json: false, profil: { json: "objet" }, fetch: faux([rep("ok")], vus) });
    expect(corps(vus[0])).not.toHaveProperty("response_format");
    expect(corps(vus[1])).not.toHaveProperty("response_format");
  });
  test("images : texte puis images en data URL base64", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("openai"), cle: "k", modele: "m", images: [{ type: "image/png", base64: "AAA=" }, { type: "image/jpeg", base64: "BBB=" }], fetch: faux([rep("ok")], vus) });
    expect(corps(vus[0]).messages).toEqual([{ role: "user", content: [
      { type: "text", text: "Bonjour" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAA=" } },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,BBB=" } },
    ] }]);
  });
  test("local : pas d'en-tête authorization", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("ollama"), modele: "llama", fetch: faux([rep("ok")], vus) });
    expect(vus[0].url).toBe("http://localhost:11434/v1/chat/completions");
    expect(entetes(vus[0]).authorization).toBeUndefined();
  });
  test("adresse d'un autre hôte local pour Ollama (url donnée)", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("ollama"), modele: "llama", url: "http://192.168.1.50:11434/v1/", fetch: faux([rep("ok")], vus) });
    expect(vus[0].url).toBe("http://192.168.1.50:11434/v1/chat/completions");
  });
});

describe("réponse", () => {
  test("texte, modèle renvoyé, jetons, cache, coût de la table", async () => {
    const r = await appelerChat({ ...base, fournisseur: f("openai"), cle: "k", modele: "gpt-6.2-sol",
      fetch: faux([rep("salut", { usage: { prompt_tokens: 1000, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 400 } } })]) });
    expect(r.texte).toBe("salut");
    expect(r.modele).toBe("m-exact");
    expect(r.jetons).toEqual({ entree: 600, sortie: 200, cacheLecture: 400 });
    expect(r.connu).toBe(true);
    expect(r.cout).toBeGreaterThan(0);
  });
  test("contenu en tableau de parties", async () => {
    const r = await appelerChat({ ...base, fournisseur: f("mistral"), cle: "k", modele: "m", fetch: faux([rep([{ type: "text", text: "a" }, { type: "text", text: "b" }])]) });
    expect(r.texte).toBe("ab");
  });
  test("usage.cost (OpenRouter) pris tel quel ; modèle hors table : coût inconnu", async () => {
    const a = await appelerChat({ ...base, fournisseur: f("openrouter"), cle: "k", modele: "x/y", fetch: faux([rep("ok", { usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.0042 } })]) });
    expect(a).toMatchObject({ cout: 0.0042, connu: true });
    const b = await appelerChat({ ...base, fournisseur: f("openrouter"), cle: "k", modele: "x/y", fetch: faux([rep("ok")]) });
    expect(b).toMatchObject({ cout: 0, connu: false });
    const c = await appelerChat({ ...base, fournisseur: f("ollama"), modele: "llama", fetch: faux([rep("ok")]) });
    expect(c).toMatchObject({ cout: 0, connu: true });
  });
  test("réponse vide coupée par la limite : erreur qui le dit", async () => {
    const coupee = new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }], usage: { prompt_tokens: 5, completion_tokens: 5500 } }), { status: 200 });
    await expect(appelerChat({ ...base, fournisseur: f("openai"), cle: "k", modele: "m", fetch: faux([coupee]) })).rejects.toThrow(/length|limite|coupée/i);
  });
});

describe("erreurs", () => {
  const essai = (r: Response[], id = "openai", extra: Record<string, unknown> = {}) =>
    appelerChat({ ...base, fournisseur: f(id), cle: "k", modele: "mon-modele", fetch: faux(r), ...extra }).catch((e): any => e);
  test("401 et 403 : clé refusée, définitive", async () => {
    for (const s of [401, 403]) {
      const e = await essai([erreur(s, "Incorrect API key provided")]);
      expect(e).toBeInstanceOf(ErreurClaude);
      expect(e).toMatchObject({ definitive: true, code: "cle-refusee" });
      expect(e.message).toMatch(/OpenAI/);
    }
  });
  test("402 et crédits ou quota insuffisants (même en 429) : définitive", async () => {
    expect(await essai([erreur(402, "Insufficient credits")])).toMatchObject({ definitive: true, code: "credits" });
    expect(await essai([erreur(429, "You exceeded your current quota, please check your plan and billing details.", "insufficient_quota")])).toMatchObject({ definitive: true, code: "credits" });
    expect(await essai([erreur(400, "Your credit balance is too low")], "mistral")).toMatchObject({ definitive: true, code: "credits" });
  });
  test("404 : modèle inconnu, avec son nom", async () => {
    const e = await essai([erreur(404, "The model `mon-modele` does not exist")]);
    expect(e).toMatchObject({ definitive: true, code: "modele-inconnu" });
    expect(e.message).toContain("mon-modele");
  });
  test("400 contexte dépassé : définitive et lisible", async () => {
    const e = await essai([erreur(400, "This model's maximum context length is 8192 tokens. However, you requested 30000 tokens", "context_length_exceeded")]);
    expect(e).toMatchObject({ definitive: true, code: "contexte" });
    expect(e.message).toMatch(/contexte/i);
    expect(e.message).toContain("mon-modele");
    expect(await essai([erreur(400, "prompt is too long: context_length 5000")], "groq")).toMatchObject({ code: "contexte" });
  });
  test("autre 400 : erreur lisible, non définitive, un seul appel", async () => {
    const vus: Vu[] = [];
    const e = await appelerChat({ ...base, fournisseur: f("openai"), cle: "k", modele: "m", fetch: faux([erreur(400, "bad param")], vus) }).catch((x): any => x);
    expect(e).toMatchObject({ definitive: false, code: "api" });
    expect(e.message).toContain("bad param");
    expect(vus.length).toBe(1);
  });
  test("429 et 5xx : 3 essais puis erreur ; réussit au deuxième", async () => {
    const vus: Vu[] = [];
    const e = await appelerChat({ ...base, fournisseur: f("groq"), cle: "k", modele: "m", fetch: faux([erreur(429, "rate"), erreur(503, "down"), erreur(500, "boom")], vus) }).catch((x): any => x);
    expect(vus.length).toBe(3);
    expect(e).toMatchObject({ definitive: false, code: "api-indisponible" });
    expect(e.message).toMatch(/3 essais/);
    const ok = await appelerChat({ ...base, fournisseur: f("groq"), cle: "k", modele: "m", fetch: faux([erreur(502, "x"), rep("bon")]) });
    expect(ok.texte).toBe("bon");
  });
  test("attente croissante entre essais", async () => {
    const attentes: number[] = [];
    await appelerChat({ ...base, attente: 10, attendre: async (ms) => { attentes.push(ms); }, fournisseur: f("groq"), cle: "k", modele: "m", fetch: faux([erreur(429, "a"), erreur(429, "b"), rep("ok")]) });
    expect(attentes).toEqual([10, 20]);
  });
  test("corps d'erreur illisible : début du texte", async () => {
    const e = await essai([new Response("<html>Bad gateway</html>", { status: 400 })]);
    expect(e.message).toContain("Bad gateway");
  });
});

describe("garde d'origine : une clé ne part jamais ailleurs", () => {
  for (const fo of CATALOGUE.filter((x) => x.protocole === "openai" && x.urlBase)) {
    test(`${fo.id} : adresse étrangère refusée avant l'envoi, clé jamais envoyée`, async () => {
      const vus: Vu[] = [];
      const voisin = new URL(fo.urlBase!);
      voisin.hostname += ".evil.example"; // api.openai.com.evil.example, localhost.evil.example…
      for (const url of ["https://evil.example/v1", voisin.toString(), "http://api.openai.com/v1"]) {
        await expect(appelerChat({ ...base, fournisseur: fo, cle: "SECRET", modele: "m", url, fetch: faux([rep("ok")], vus) })).rejects.toThrow(/refusée|adresse/i);
      }
      expect(vus.length).toBe(0);
      // l'adresse du catalogue passe, et la clé n'est dans aucune autre requête
      await appelerChat({ ...base, fournisseur: fo, cle: "SECRET", modele: "m", fetch: faux([rep("ok")], vus) });
      expect(vus.length).toBe(1);
      expect(new URL(vus[0].url).origin).toBe(new URL(fo.urlBase!).origin);
    });
  }
  test("la redirection n'est pas suivie (la clé ne suit pas)", async () => {
    const vus: Vu[] = [];
    await appelerChat({ ...base, fournisseur: f("openai"), cle: "k", modele: "m", fetch: faux([rep("ok")], vus) });
    expect(vus[0].init.redirect).toBe("error");
  });
  test("compatible : seulement l'adresse liée", async () => {
    const vus: Vu[] = [];
    await expect(appelerChat({ ...base, fournisseur: f("compatible"), cle: "k", modele: "m", fetch: faux([rep("ok")], vus) })).rejects.toThrow(/adresse/i);
    await expect(appelerChat({ ...base, fournisseur: f("compatible"), cle: "k", modele: "m", url: "https://autre.test/v1", urlLiee: "https://mon.test/v1", fetch: faux([rep("ok")], vus) })).rejects.toThrow(/refusée/i);
    expect(vus.length).toBe(0);
    await appelerChat({ ...base, fournisseur: f("compatible"), cle: "k", modele: "m", url: "https://mon.test/v1", urlLiee: "https://mon.test/v1", fetch: faux([rep("ok")], vus) });
    expect(vus[0].url).toBe("https://mon.test/v1/chat/completions");
  });
  test("local : hôte public refusé", async () => {
    const vus: Vu[] = [];
    await expect(appelerChat({ ...base, fournisseur: f("ollama"), modele: "m", url: "https://evil.test/v1", fetch: faux([rep("ok")], vus) })).rejects.toThrow(/refusée/i);
    expect(vus.length).toBe(0);
  });
});
