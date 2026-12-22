// Interface Claude (lot 0.1 de l'app publique) : prix, branches locale, clé personnelle, Worker, MCP, CLI du client,
// choix de la branche, coûts notés dans couts.json. Aucun appel réel : CLI, fetch et fichiers simulés.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import PRIX from "../src/claude/prix.json";
import { coutDe, identifiantModele } from "../src/claude/prix";
import { analyserSortieClaudeP, claudeCliClient, claudeLocal, MENTION_CLAUDE_CODE } from "../src/claude/local";
import { appelerMessages } from "../src/claude/messages";
import { claudeCle } from "../src/claude/cle";
import { claudeWorker } from "../src/claude/worker";
import { claudeFourni } from "../src/claude/fournie";
import { appelerEtNoter, brancheChoisie, choisirClaude, commeClaude } from "../src/claude";
import { ErreurClaude } from "../src/claude/types";
import { construirePrompt } from "../src/prompts";
import { lireCouts } from "../src/couts";

const tmp = () => mkdtempSync(join(tmpdir(), "ms-claude-"));
const CHARTE = { titre: "Menuiserie Dubois", brief: "artisan à Tours" };

describe("prix des modèles", () => {
  test("un seul fichier daté avec sa source", () => {
    expect(PRIX.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(PRIX.source).toStartWith("https://");
    expect(identifiantModele("sonnet")).toBe("claude-sonnet-5-5");
    expect(identifiantModele("opus")).toBe("claude-opus-5-5");
  });
  test("coût = jetons × prix au million, cache compris", () => {
    // Sonnet 5.5 : 2 $ entrée, 10 $ sortie, 0,10 $ lecture de cache, 2,50 $ écriture.
    expect(coutDe("claude-sonnet-5-5", { entree: 10_000, sortie: 3_000 })).toBeCloseTo(0.05, 10);
    expect(coutDe("claude-opus-5-5", { entree: 1_000_000, sortie: 0, cacheLecture: 1_000_000, cacheEcriture: 1_000_000 })).toBeCloseTo(4 + 0.2 + 5, 10);
  });
  test("paliers : au-delà de 100 000 jetons de prompt (cache compris), toute la requête au prix du palier (Haiku 5.5)", () => {
    // Haiku 5.5 : 0,10 / 0,50 $ jusqu'à 100 000 jetons de prompt, 0,50 / 2,50 $ au-delà ; lecture de cache 0,01 puis 0,05 $.
    expect(coutDe("claude-haiku-5-5", { entree: 100_000, sortie: 1_000 })).toBeCloseTo(100_000 * 0.1e-6 + 1_000 * 0.5e-6, 12);
    expect(coutDe("claude-haiku-5-5", { entree: 60_000, sortie: 1_000, cacheLecture: 40_001 })).toBeCloseTo(60_000 * 0.5e-6 + 40_001 * 0.05e-6 + 1_000 * 2.5e-6, 12);
    // Sonnet 5.5 : contexte long au prix standard, pas de palier.
    expect(coutDe("claude-sonnet-5-5", { entree: 500_000, sortie: 0 })).toBeCloseTo(1, 12);
  });
  test("modèle inconnu : erreur plutôt qu'un coût nul", () => {
    expect(() => coutDe("claude-inconnu", { entree: 1, sortie: 1 })).toThrow(/prix/);
  });
});

describe("branche locale (claude -p)", () => {
  const sortie = {
    type: "result", is_error: false, result: '{"ok": true}', total_cost_usd: 0.1234,
    usage: { input_tokens: 10, output_tokens: 500, cache_read_input_tokens: 9000, cache_creation_input_tokens: 2000 },
    modelUsage: {
      "claude-sonnet-5-5": { inputTokens: 10, outputTokens: 500, cacheReadInputTokens: 9000, cacheCreationInputTokens: 2000, costUSD: 0.12 },
      "claude-haiku-5-5": { inputTokens: 300, outputTokens: 20, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.0034 },
    },
  };
  test("lit texte, coût annoncé, jetons de tous les modèles et modèle principal", () => {
    const r = analyserSortieClaudeP(JSON.stringify(sortie), "", 0);
    expect(r.texte).toBe('{"ok": true}');
    expect(r.cout).toBe(0.1234);
    expect(r.modele).toBe("claude-sonnet-5-5");
    expect(r.jetons).toEqual({ entree: 310, sortie: 520, cacheLecture: 9000, cacheEcriture: 2000 });
  });
  test("quota atteint : erreur définitive", () => {
    try {
      analyserSortieClaudeP(JSON.stringify({ is_error: true, result: "limit", api_error: "usage_limit_reached" }), "", 1);
      throw new Error("pas d'erreur");
    } catch (e) {
      expect(e).toBeInstanceOf(ErreurClaude);
      expect((e as ErreurClaude).definitive).toBe(true);
      expect((e as ErreurClaude).quota).toBe(true);
    }
  });
  test("le prompt de la route part sur stdin ; Read seulement quand la route montre des images", async () => {
    const vus: { args: string[]; stdin: string }[] = [];
    const c = claudeLocal({ executer: async (args, stdin) => { vus.push({ args, stdin }); return { code: 0, stdout: JSON.stringify(sortie), stderr: "" }; } });
    const r = await c.appeler("charte", CHARTE);
    expect(r.fournisseur).toBe("claude -p (Max)");
    expect(vus[0].stdin).toBe(construirePrompt("charte", CHARTE));
    expect(vus[0].args).toEqual(["claude", "-p", "--model", "sonnet", "--output-format", "json"]);
    await c.appeler("relecture", { images: [{ format: "16:9", part: 0.6, chemin: "/a.png" }], intention: "x" });
    expect(vus[1].args).toEqual(["claude", "-p", "--model", "sonnet", "--output-format", "json", "--allowedTools", "Read"]);
    expect(vus[1].stdin).toContain("/a.png");
  });
  test("modèle refusé pour la route : erreur avant l'appel", async () => {
    const c = claudeLocal({ executer: async () => { throw new Error("ne doit pas être appelé"); } });
    await expect(c.appeler("charte", CHARTE, { modele: "opus" })).rejects.toThrow(/modèle « opus » non permis/);
  });
});

// Réponse de l'API Messages simulée.
function fauxFetch(reponses: (Response | (() => Response))[], vus: { url: string; init: RequestInit }[] = []): typeof fetch {
  let n = 0;
  return (async (url: string | URL | Request, init?: RequestInit) => {
    vus.push({ url: String(url), init: init ?? {} });
    const r = reponses[Math.min(n++, reponses.length - 1)];
    return typeof r === "function" ? r() : r.clone();
  }) as typeof fetch;
}
const okMessages = (texte = '{"ok": true}', usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }) =>
  new Response(JSON.stringify({ id: "msg_1", model: "claude-sonnet-5-5", content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage }), { status: 200 });

describe("API Messages (partagée par la clé personnelle et le Worker)", () => {
  test("requête : modèle, plafond de jetons, images puis texte, en-têtes ; réponse : texte, jetons, coût", async () => {
    const vus: { url: string; init: RequestInit }[] = [];
    const r = await appelerMessages({
      cle: "sk-test", modele: "claude-sonnet-5-5", maxJetons: 1500, prompt: "Bonjour",
      images: [{ type: "image/png", base64: "AAAA" }], fetch: fauxFetch([okMessages()], vus),
    });
    expect(vus[0].url).toBe("https://api.anthropic.com/v1/messages");
    const h = vus[0].init.headers as Record<string, string>;
    expect(h["x-api-key"]).toBe("sk-test");
    expect(h["anthropic-version"]).toBe("2023-06-01");
    const corps = JSON.parse(String(vus[0].init.body));
    expect(corps.model).toBe("claude-sonnet-5-5");
    expect(corps.max_tokens).toBe(1500);
    expect(corps.messages[0].content.map((c: { type: string }) => c.type)).toEqual(["image", "text"]);
    expect(corps.messages[0].content[0].source).toEqual({ type: "base64", media_type: "image/png", data: "AAAA" });
    expect(r.texte).toBe('{"ok": true}');
    expect(r.jetons).toEqual({ entree: 1000, sortie: 200, cacheLecture: 0, cacheEcriture: 0 });
    expect(r.cout).toBeCloseTo(1000 * 2e-6 + 200 * 10e-6, 12);
  });
  test("surcharge passagère : nouvel essai, puis réponse", async () => {
    const r = await appelerMessages({
      cle: "k", modele: "claude-sonnet-5-5", maxJetons: 10, prompt: "x", attente: 0,
      fetch: fauxFetch([new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }), { status: 529 }), okMessages()]),
    });
    expect(r.texte).toBe('{"ok": true}');
  });
  test("clé refusée ou plafond de dépense atteint : erreurs définitives et claires", async () => {
    const e401 = new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401 });
    await expect(appelerMessages({ cle: "k", modele: "claude-sonnet-5-5", maxJetons: 10, prompt: "x", fetch: fauxFetch([e401]) }))
      .rejects.toMatchObject({ definitive: true, code: "cle-refusee" });
    const plafond = new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC." } }), { status: 400 });
    await expect(appelerMessages({ cle: "k", modele: "claude-sonnet-5-5", maxJetons: 10, prompt: "x", fetch: fauxFetch([plafond]) }))
      .rejects.toMatchObject({ definitive: true, code: "plafond-anthropic" });
  });
});

describe("branche clé personnelle", () => {
  test("prompt construit sur la machine, images jointes lues sur le disque, coût au prix API", async () => {
    const d = tmp();
    writeFileSync(join(d, "a.png"), Buffer.from([1, 2, 3]));
    const vus: { url: string; init: RequestInit }[] = [];
    const c = claudeCle({ cle: "sk-perso", fetch: fauxFetch([okMessages()], vus) });
    const donnees = { images: [{ format: "16:9" as const, part: 0.6, chemin: join(d, "a.png") }], intention: "un tableau" };
    const r = await c.appeler("relecture", donnees);
    const corps = JSON.parse(String(vus[0].init.body));
    expect(corps.messages[0].content[0].source.data).toBe(Buffer.from([1, 2, 3]).toString("base64"));
    expect(corps.messages[0].content[1].text).toBe(construirePrompt("relecture", donnees, "jointes"));
    expect(corps.messages[0].content[1].text).not.toContain(d); // aucun chemin du disque dans le prompt
    expect(r.fournisseur).toBe("API Anthropic (clé personnelle)");
    expect(r.cout).toBeGreaterThan(0);
  });
  test("sans clé : erreur définitive qui dit où la mettre", async () => {
    const c = claudeCle({ cle: "", fetch: fauxFetch([okMessages()]) });
    await expect(c.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "cle-absente" });
  });
  test("clé illisible dans l'app (reconstruite) : le message dit de la ressaisir", async () => {
    const c = claudeCle({ cle: "", illisible: true, fetch: fauxFetch([okMessages()]) });
    await expect(c.appeler("charte", CHARTE)).rejects.toThrow(/ressaisir/);
  });
});

describe("branche Worker (mode crédits)", () => {
  const okWorker = () => new Response(JSON.stringify({
    texte: '{"ok": true}', modele: "claude-sonnet-5-5", jetons: { entree: 900, sortie: 100 }, cout: 0.0028, credits: { debites: 1, solde: 9 },
  }), { status: 200 });
  test("données structurées par route, jamais de prompt ; chemins du disque remplacés ; jeton de session", async () => {
    const d = tmp();
    writeFileSync(join(d, "a.png"), Buffer.from([9]));
    const vus: { url: string; init: RequestInit }[] = [];
    const c = claudeWorker({ url: "http://127.0.0.1:8787", jeton: "sess-1", fetch: fauxFetch([okWorker()], vus) });
    const r = await c.appeler("relecture", { images: [{ format: "16:9", part: 0.2, chemin: join(d, "a.png") }], intention: "x" }, { idempotence: "cle-1" });
    expect(vus[0].url).toBe("http://127.0.0.1:8787/v1/claude/relecture");
    expect((vus[0].init.headers as Record<string, string>).authorization).toBe("Bearer sess-1");
    const corps = JSON.parse(String(vus[0].init.body));
    expect(corps.prompt).toBeUndefined();
    expect(corps.idempotence).toBe("cle-1");
    expect(corps.donnees.intention).toBe("x");
    expect(JSON.stringify(corps.donnees)).not.toContain(d);
    expect(corps.images).toEqual([{ type: "image/png", base64: Buffer.from([9]).toString("base64") }]);
    expect(r).toMatchObject({ texte: '{"ok": true}', cout: 0.0028, fournisseur: "Worker Motion-Studio (crédits)", credits: { debites: 1, solde: 9 } });
  });
  test("crédits épuisés, plafond du jour, plafond de l'organisation, session : arrêt définitif, texte écrit d'après le code", async () => {
    const { texteErreurService } = await import("../src/i18n/erreurs-service");
    for (const [statut, code] of [[402, "credits"], [429, "plafond-jour"], [503, "plafond-organisation"], [401, "session"]] as const) {
      const rep = new Response(JSON.stringify({ erreur: { code, message: `message ${code}` } }), { status: statut });
      const c = claudeWorker({ url: "http://w", jeton: "s", fetch: fauxFetch([rep]) });
      // Finitions web : texte du studio d'après le code (sans dollars) ; crédits sans détails chiffrés : message du service.
      await expect(c.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code, message: texteErreurService({ code, message: `message ${code}` }, statut) });
    }
  });
  test("panne réseau : un nouvel essai avec la même clé d'idempotence (pas de double débit)", async () => {
    const vus: { url: string; init: RequestInit }[] = [];
    let n = 0;
    const f = (async (u: string, i: RequestInit) => { vus.push({ url: u, init: i }); if (n++ === 0) throw new TypeError("fetch failed"); return okWorker(); }) as unknown as typeof fetch;
    const c = claudeWorker({ url: "http://w", jeton: "s", fetch: f });
    await c.appeler("charte", CHARTE);
    const cles = vus.map((v) => JSON.parse(String(v.init.body)).idempotence);
    expect(cles).toHaveLength(2);
    expect(cles[0]).toBe(cles[1]);
    expect(cles[0]).toMatch(/[0-9a-f-]{36}/);
  });
});

describe("branche MCP (le Claude du client répond)", () => {
  test("la réponse fournie est rendue une fois ; un refus arrête la boucle avec sa raison", async () => {
    const c = claudeFourni({ charte: '{"fond": "#fff"}' });
    expect((await c.appeler("charte", CHARTE)).texte).toBe('{"fond": "#fff"}');
    await expect(c.appeler("charte", { ...CHARTE, refus: "contraste trop faible" }))
      .rejects.toMatchObject({ definitive: true, code: "reponse-refusee", message: expect.stringContaining("contraste trop faible") });
  });
  test("sans réponse fournie : le moteur ne contacte aucun Claude et renvoie vers la consigne", async () => {
    const c = choisirClaude(undefined, { MS_CLAUDE: "mcp" });
    await expect(c.appeler("storyboard", {} as never)).rejects.toMatchObject({ definitive: true, code: "mcp" });
  });
});

describe("branche CLI du client (activée en v1, conditions publiées d'Anthropic)", () => {
  const sortieOk = JSON.stringify({ result: '{"fond": "#fff"}', total_cost_usd: 0.01, modelUsage: { "claude-sonnet-5-5": { inputTokens: 10, outputTokens: 5, costUSD: 0.01 } } });
  test("lance le claude installé par l'utilisateur, avec son environnement intact sauf nos secrets", async () => {
    const vus: { args: string[]; env?: Record<string, string | undefined> }[] = [];
    const c = claudeCliClient({
      env: { PATH: "/usr/bin", ANTHROPIC_API_KEY: "sa-cle", CLAUDE_CONFIG_DIR: "/chez/lui", MS_CLE_ANTHROPIC: "notre-cle", MS_WORKER_JETON: "notre-jeton", MS_BUREAU_JETON: "jeton-du-pont" },
      executer: async (args, _stdin, env) => { vus.push({ args, env }); return { code: 0, stdout: sortieOk, stderr: "" }; },
    });
    const r = await c.appeler("charte", CHARTE);
    expect(vus[0].args[0]).toBe("claude");
    expect(vus[0].args).toContain("-p");
    expect(vus[0].env).toMatchObject({ PATH: "/usr/bin", ANTHROPIC_API_KEY: "sa-cle", CLAUDE_CONFIG_DIR: "/chez/lui" });
    expect(vus[0].env).not.toHaveProperty("MS_CLE_ANTHROPIC");
    expect(vus[0].env).not.toHaveProperty("MS_WORKER_JETON");
    expect(vus[0].env).not.toHaveProperty("MS_BUREAU_JETON");
    expect(r.fournisseur).toContain("facturé à l'utilisateur");
    expect(c.branche).toBe("cli-client");
  });
  test("choisie par MS_CLAUDE, sans réglage caché", () => {
    expect(choisirClaude(undefined, { MS_CLAUDE: "cli-client" }).branche).toBe("cli-client");
  });
  test("Claude Code absent ou non connecté : erreur définitive qui dit quoi faire", async () => {
    const absent = claudeCliClient({ env: {}, executer: async () => { throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }); } });
    await expect(absent.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "claude-absent" });
    const deconnecte = claudeCliClient({ env: {}, executer: async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, result: "Invalid API key · Please run /login" }), stderr: "" }) });
    await expect(deconnecte.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "claude-connexion", message: expect.stringContaining("/login") });
  });
  test("mention permise : en texte, sans marque Anthropic dans le nom du produit", () => {
    expect(MENTION_CLAUDE_CODE).toBe("Fonctionne avec Claude Code");
  });
});

describe("choix de la branche", () => {
  test("projet.json d'abord, puis MS_CLAUDE, sinon locale", () => {
    const d = tmp();
    expect(brancheChoisie(d, {})).toBe("local");
    expect(brancheChoisie(d, { MS_CLAUDE: "worker" })).toBe("worker");
    writeFileSync(join(d, "projet.json"), JSON.stringify({ claude: "cle" }));
    expect(brancheChoisie(d, { MS_CLAUDE: "worker" })).toBe("cle");
  });
  test("branche inconnue : erreur claire", () => {
    expect(() => brancheChoisie(undefined, { MS_CLAUDE: "gpt" })).toThrow(/local, worker, cle, mcp, cli-client/);
  });
});

describe("coûts notés", () => {
  test("chaque appel écrit modèle, jetons, coût et fournisseur dans couts.json", async () => {
    const d = tmp();
    const c = claudeCle({ cle: "k", fetch: fauxFetch([okMessages("{}", { input_tokens: 5000, output_tokens: 1000, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 })]) });
    const texte = await appelerEtNoter(c, "charte", CHARTE, { dossier: d, quoi: "charte du sujet" });
    expect(texte).toBe("{}");
    const [l] = lireCouts(d).postes;
    expect(l).toMatchObject({ quoi: "charte du sujet", poste: "claude", route: "charte", fournisseur: "API Anthropic (clé personnelle)", modele: "claude-sonnet-5-5", devise: "USD",
      jetons: { entree: 5000, sortie: 1000, cacheLecture: 100, cacheEcriture: 0 } });
    expect(l.cout).toBeCloseTo(5000 * 2e-6 + 1000 * 10e-6 + 100 * 0.1e-6, 12);
  });
  test("une fonction (tests, anciens appelants) devient un Claude qui reçoit le prompt de la route", async () => {
    const prompts: string[] = [];
    const c = commeClaude((p: string) => { prompts.push(p); return "rep"; });
    expect((await c.appeler("charte", CHARTE)).texte).toBe("rep");
    expect(prompts[0]).toBe(construirePrompt("charte", CHARTE));
  });
});

describe("coûts du studio", () => {
  test("claude -p : coût indicatif (abonnement) ; API et Worker : vraie dépense", async () => {
    const { coutsDesFilms } = await import("../src/serveur/listes");
    const r = tmp();
    mkdirSync(join(r, "demo"));
    writeFileSync(join(r, "demo", "couts.json"), JSON.stringify({ postes: [
      { date: "2026-12-08T10:00:00Z", quoi: "storyboard", poste: "claude", fournisseur: "claude -p (Max)", cout: 0.1, devise: "USD" },
      { date: "2026-12-08T10:00:00Z", quoi: "storyboard", poste: "claude", fournisseur: "Worker Motion-Studio (crédits)", cout: 0.03, devise: "USD" },
      { date: "2026-12-08T10:00:00Z", quoi: "relecture", poste: "claude", fournisseur: "API Anthropic (clé personnelle)", cout: 0.02, devise: "USD" },
      { date: "2026-12-08T10:00:00Z", quoi: "retouche", poste: "claude", fournisseur: "Claude Code de l'utilisateur (facturé à l'utilisateur)", cout: 0.5, devise: "USD" },
    ] }));
    const c = coutsDesFilms(r);
    // Le Claude Code de l'utilisateur passe par son abonnement : indicatif, comme claude -p.
    expect(c.films[0].claude).toEqual({ USD: 0.6 });
    expect(c.films[0].total).toEqual({ USD: 0.05 });
    expect(c.mois[0]).toEqual({ mois: "2026-12", total: { USD: 0.05 } });
  });
});

describe("module partagé avec le service", () => {
  test("prompts, routes, prix et API Messages se bâtissent pour un navigateur ou un Worker (ni disque, ni Bun)", async () => {
    const racine = join(import.meta.dir, "..");
    const r = await Bun.build({ entrypoints: ["src/prompts/index.ts", "src/claude/messages.ts", "src/claude/routes.ts"].map((f) => join(racine, f)), target: "browser" });
    expect(r.logs.filter((l) => l.level === "error").map(String)).toEqual([]);
    expect(r.success).toBe(true);
    for (const o of r.outputs) {
      const code = await o.text();
      expect(code).not.toMatch(/from\s*"node:|require\("node:|Bun\.(spawn|file|write)/);
      if (o.path.includes("index")) expect(code).toContain("ms-kit"); // KIT.md embarqué comme texte
    }
  });
});
