// Worker du studio web en production (lot W9) : CSP, hôtes, relais vers le service.
import { describe, expect, test } from "bun:test";
import worker, { relayer, type Env } from "../ui/web/worker/worker";
import { avecEntetes, HOTE_RENDU, HOTE_STUDIO, politiqueStudio } from "../ui/web/worker/en-tetes";

const fichier = (chemin: string, type: string, corps = "x") => new Response(corps, { headers: { "content-type": type } });
const env = (extra: Partial<Env> = {}): Env => ({ ASSETS: { fetch: async (r) => fichier(new URL(r.url).pathname, new URL(r.url).pathname.endsWith(".js") ? "text/javascript" : "text/html") }, SERVICE_URL: "https://service.exemple", RELAIS_JETON: "secret", ...extra });

describe("CSP de la page du studio", () => {
  const csp = politiqueStudio();
  const directive = (n: string) => csp.split("; ").find((d) => d.startsWith(`${n} `))!;
  test("jamais d'eval ni de script d'un autre site", () => {
    expect(csp).not.toMatch(/(?<!wasm-)unsafe-eval/);
    expect(directive("script-src")).toBe("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).not.toMatch(/jsdelivr|cdnjs|unpkg|esm\.sh|huggingface/);
  });
  test("connexions : soi, les fournisseurs du catalogue appelables d'une page, les serveurs locaux, poids de whisper ; rien d'autre", () => {
    const c = directive("connect-src").split(" ");
    expect(c.filter((x) => x.startsWith("https://")).sort()).toEqual([
      "https://api.anthropic.com", "https://api.deepseek.com", "https://api.fireworks.ai", "https://api.groq.com", "https://api.mistral.ai", "https://api.openai.com",
      "https://api.together.xyz", "https://generativelanguage.googleapis.com", "https://openrouter.ai", "https://remotion.media"]);
    expect(c.filter((x) => x.startsWith("http://"))).toEqual(["http://localhost:11434", "http://127.0.0.1:11434", "http://localhost:1234", "http://127.0.0.1:1234"]);
    expect(c).not.toContain("*");
    expect(c).not.toContain("https:");
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive("base-uri")).toBe("base-uri 'self'");
    expect(directive("form-action")).toBe("form-action 'self'");
    expect(directive("object-src")).toBe("object-src 'none'");
  });
  test("le cadre de rendu a sa propre origine, listée en frame-src", () => {
    expect(directive("frame-src")).toContain(`https://${HOTE_RENDU}`);
    expect(HOTE_RENDU).toBe(`rendu.${HOTE_STUDIO}`);
  });
});

describe("hôtes et chemins", () => {
  const demander = (url: string, init?: RequestInit, e = env()) => worker.fetch(new Request(url, init), e);
  test("le studio sert sa page avec la CSP, et ne sert jamais /rendu/", async () => {
    const r = await demander(`https://${HOTE_STUDIO}/`);
    expect(r.headers.get("content-security-policy")).toBe(politiqueStudio());
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await demander(`https://${HOTE_STUDIO}/rendu/`)).status).toBe(404);
  });
  test("le cadre de rendu : sa CSP à lui, rien hors de /rendu/", async () => {
    const r = await demander(`https://${HOTE_RENDU}/rendu/`);
    const csp = r.headers.get("content-security-policy")!;
    expect(csp).toContain(`script-src https://${HOTE_RENDU}/rendu/ 'unsafe-eval'`);
    expect(csp).toContain("sandbox allow-scripts allow-same-origin");
    expect((await demander(`https://${HOTE_RENDU}/`)).status).toBe(404);
    expect((await demander(`https://${HOTE_RENDU}/v1/compte`)).status).toBe(404);
  });
  test("le cadre d'aperçu des scènes libres : page fabriquée, CSP sans connexion", async () => {
    const r = await demander(`https://${HOTE_STUDIO}/bac-a-sable/`);
    expect(r.headers.get("content-security-policy")).toContain("connect-src 'none'");
    expect(await r.text()).toContain("<script");
  });
  test("fichiers hachés en cache long, service worker jamais en cache", () => {
    expect(avecEntetes("/assets/a-1.js", HOTE_STUDIO, fichier("", "text/javascript")).headers.get("cache-control")).toContain("immutable");
    expect(avecEntetes("/sw.js", HOTE_STUDIO, fichier("", "text/javascript")).headers.get("cache-control")).toBe("no-cache");
  });
  test("méthodes d'écriture refusées hors /v1", async () => {
    expect((await demander(`https://${HOTE_STUDIO}/index.html`, { method: "POST", body: "x" })).status).toBe(405);
  });
});

describe("relais vers le service", () => {
  test("passe la méthode, le corps et la session ; retire les en-têtes cf-/x-ms- du visiteur ; pose le secret et l'IP", async () => {
    const vus: { url: string; init: RequestInit }[] = [];
    const vrai = globalThis.fetch;
    globalThis.fetch = (async (u: string | URL, init: RequestInit) => { vus.push({ url: String(u), init }); return new Response('{"ok":true}', { status: 201, headers: { "content-type": "application/json" } }); }) as typeof fetch;
    try {
      const req = new Request(`https://${HOTE_STUDIO}/v1/connexion?x=1`, { method: "POST", body: '{"email":"a@b.fr"}', headers: { authorization: "Bearer s", "content-type": "application/json", "x-ms-ip-client": "6.6.6.6", "x-ms-relais": "pirate", "cf-connecting-ip": "1.2.3.4" } });
      const r = await relayer(req, env(), new URL(req.url));
      expect(r.status).toBe(201);
      expect(vus[0].url).toBe("https://service.exemple/v1/connexion?x=1");
      const h = new Headers(vus[0].init.headers);
      expect(h.get("authorization")).toBe("Bearer s");
      expect(h.get("x-ms-relais")).toBe("secret");
      expect(h.get("x-ms-ip-client")).toBe("1.2.3.4");
      expect(h.get("cf-connecting-ip")).toBeNull();
      expect(vus[0].init.method).toBe("POST");
    } finally { globalThis.fetch = vrai; }
  });
  test("sans secret : 503 franc ; service injoignable : 502 en JSON", async () => {
    const req = new Request(`https://${HOTE_STUDIO}/v1/compte`);
    expect((await relayer(req, env({ RELAIS_JETON: undefined }), new URL(req.url))).status).toBe(503);
    const vrai = globalThis.fetch;
    globalThis.fetch = (async () => { throw new Error("réseau"); }) as typeof fetch;
    try {
      const r = await relayer(req, env(), new URL(req.url));
      expect(r.status).toBe(502);
      expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe("service");
    } finally { globalThis.fetch = vrai; }
  });
});
