// Claude Code par le Claude Agent SDK (branches « local » et « cli-client ») : options passées, lecture du résultat, erreurs,
// connexion par les réglages, binaire choisi. `query` est injecté : aucun appel réel. Un seul test lance un processus, un faux
// binaire, pour vérifier qu'il ne survit pas à un échec.
import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { choisirClaude } from "../src/claude";
import { cheminClaudeTelecharge, commandeConnexion, connecterClaudeCode, etatConnexion, lireEtatConnexion, trouverClaudeCode, VERSION_CLAUDE_CODE } from "../src/claude/claude-code";
import { claudeCliClient, claudeLocal, MENTION_CLAUDE_CODE } from "../src/claude/local";
import { sansIdentite, type Interroger, type OptionsSdk } from "../src/claude/sdk";
import { ErreurClaude } from "../src/claude/types";
import { construirePrompt } from "../src/prompts";

const RACINE = join(import.meta.dir, "..");
const tmp = () => mkdtempSync(join(tmpdir(), "ms-claude-sdk-"));
const CHARTE = { titre: "Menuiserie Dubois", brief: "artisan à Tours" };
const usage = (i: number, o: number, l: number, e: number, c: number) => ({ inputTokens: i, outputTokens: o, cacheReadInputTokens: l, cacheCreationInputTokens: e, costUSD: c });
const REUSSI = {
  type: "result", subtype: "success", is_error: false, result: '{"ok": true}', total_cost_usd: 0.1234,
  modelUsage: { "claude-haiku-5-5": usage(300, 20, 0, 0, 0.0034), "claude-sonnet-5-5": usage(10, 500, 9000, 2000, 0.12) },
};
const enErreur = (texte: string, statut: number | null = null) => ({ type: "result", subtype: "success", is_error: true, result: texte, api_error_status: statut, total_cost_usd: 0, modelUsage: {} });
const assistant = (error?: string) => ({ type: "assistant", message: { content: [] }, ...(error ? { error } : {}) });

type Vu = { prompt: string; options: Options; ferme: boolean };
/** Un `query` par essai : ses messages, puis l'exception que le SDK lève après un résultat en erreur. */
function fauxSdk(essais: { messages?: unknown[]; leve?: Error }[]) {
  const vus: Vu[] = [];
  const interroger: Interroger = ({ prompt, options }) => {
    const vu: Vu = { prompt, options, ferme: false };
    const e = essais[Math.min(vus.length, essais.length - 1)];
    vus.push(vu);
    async function* suite() { for (const m of e.messages ?? []) yield m as SDKMessage; if (e.leve) throw e.leve; }
    return Object.assign(suite(), { close: () => { vu.ferme = true; } });
  };
  const options = (o: OptionsSdk = {}): OptionsSdk => ({ interroger, env: { PATH: "/usr/bin" }, memoire: { sources: [] }, trouver: () => ({ chemin: "/bin/claude", source: "path" }), ...o });
  return { vus, options };
}
const echec = async (p: Promise<unknown>) => p.then(() => { throw new Error("pas d'erreur"); }, (e) => e as ErreurClaude);

describe("un appel", () => {
  test("texte, coût annoncé, jetons de tous les modèles, modèle principal ; le prompt de la route part tel quel", async () => {
    const f = fauxSdk([{ messages: [assistant(), REUSSI] }]);
    const c = claudeLocal(f.options());
    expect(c.branche).toBe("local");
    expect(await c.appeler("charte", CHARTE)).toEqual({
      texte: '{"ok": true}', cout: 0.1234, modele: "claude-sonnet-5-5", fournisseur: "Claude Code (abonnement)",
      jetons: { entree: 310, sortie: 520, cacheLecture: 9000, cacheEcriture: 2000 },
    });
    expect(f.vus[0].prompt).toBe(construirePrompt("charte", CHARTE));
    expect(f.vus[0].ferme).toBe(true);
  });
  test("isolé des réglages de l'utilisateur, sans outil ; Read seul quand la route montre des images", async () => {
    const f = fauxSdk([{ messages: [REUSSI] }]);
    const c = claudeLocal(f.options());
    await c.appeler("charte", CHARTE);
    expect(f.vus[0].options).toMatchObject({ model: "sonnet", settingSources: [], strictMcpConfig: true, persistSession: false, tools: [], verbatimPrompts: true, title: "MotionStudio", pathToClaudeCodeExecutable: "/bin/claude" });
    expect(f.vus[0].options.allowedTools).toBeUndefined();
    await c.appeler("relecture", { images: [{ format: "16:9", part: 0.6, chemin: "/a.png" }], intention: "x" });
    expect(f.vus[1].options).toMatchObject({ tools: ["Read"], allowedTools: ["Read"] });
    expect(f.vus[1].prompt).toContain("/a.png");
  });
  test("Read : l'image de la route seulement, tout autre fichier refusé", async () => {
    const f = fauxSdk([{ messages: [REUSSI] }]);
    await claudeLocal(f.options()).appeler("relecture", { images: [{ format: "16:9", part: 0.6, chemin: "/a.png" }], intention: "x" });
    const hook = f.vus[0].options.hooks!.PreToolUse![0].hooks[0];
    const decision = async (tool_name: string, tool_input: object) =>
      ((await hook({ hook_event_name: "PreToolUse", tool_name, tool_input } as never, undefined, { signal: new AbortController().signal })) as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;
    expect(await decision("Read", { file_path: "/a.png" })).toBeUndefined();
    for (const x of [{ file_path: "/etc/passwd" }, { file_path: "/a.png/../etc/passwd" }, {}]) expect(await decision("Read", x)).toBe("deny");
    expect(await decision("Bash", { file_path: "/a.png" })).toBe("deny");
  });
  test("sans réponse : abandonné au délai, requête fermée", async () => {
    let ferme = false;
    const interroger = (() => Object.assign((async function* () { await new Promise(() => {}); })(), { close: () => { ferme = true; } })) as unknown as Interroger;
    const f = fauxSdk([{}]);
    expect((await echec(claudeLocal(f.options({ interroger, delaiMs: 30 })).appeler("charte", CHARTE))).message).toContain("aucune réponse en");
    expect(ferme).toBe(true);
  });
  test("erreur de Claude Code : ni adresse ni organisation du compte", () => {
    expect(sansIdentite('refus pour a.b@exemple.fr (organization: "Secret SA")')).toBe("refus pour [adresse] (organization: [organisation])");
    for (const t of ["organization: Acme Corp", "Your organization Acme Corp has disabled access", "org_01ABCdef", "orgId: 01234567-89ab-cdef-0123-456789abcdef"])
      expect(sansIdentite(t)).not.toMatch(/Acme|Corp|01ABC|456789/);
    expect(sansIdentite("your organization has reached its limit")).toBe("your organization has reached its limit");
  });
  test("modèle refusé pour la route : erreur avant l'appel", async () => {
    const f = fauxSdk([{ messages: [REUSSI] }]);
    await expect(claudeLocal(f.options()).appeler("charte", CHARTE, { modele: "fort" })).rejects.toThrow(/modèle « fort » non permis/);
    expect(f.vus).toHaveLength(0);
  });
  test("cli-client : environnement de l'utilisateur intact, sauf nos secrets", async () => {
    const f = fauxSdk([{ messages: [REUSSI] }]);
    const c = claudeCliClient(f.options({ env: { PATH: "/usr/bin", ANTHROPIC_API_KEY: "sa-cle", CLAUDE_CONFIG_DIR: "/chez/lui", MS_CLE_ANTHROPIC: "a", MS_CLE_OPENAI: "b", MS_WORKER_JETON: "c", MS_BUREAU_JETON: "d" } }));
    const r = await c.appeler("charte", CHARTE);
    expect(f.vus[0].options.env).toEqual({ PATH: "/usr/bin", ANTHROPIC_API_KEY: "sa-cle", CLAUDE_CONFIG_DIR: "/chez/lui" });
    expect(r.fournisseur).toBe("Claude Code de l'utilisateur (facturé à l'utilisateur)");
    expect(c.branche).toBe("cli-client");
    expect(choisirClaude(undefined, { MS_CLAUDE: "cli-client" }).branche).toBe("cli-client");
  });
  test("mention permise : en texte, sans marque Anthropic dans le nom du produit", () => {
    expect(MENTION_CLAUDE_CODE).toBe("Fonctionne avec Claude Code");
  });
});

describe("erreurs", () => {
  test("quota : champ typé, limite refusée ou statut 429 ; définitive, avec la raison du résultat malgré l'exception du SDK", async () => {
    const leve = new Error("Claude Code process exited with code 1");
    const refusee = { type: "rate_limit_event", rate_limit_info: { status: "rejected" } };
    for (const messages of [
      [assistant("rate_limit"), enErreur("You've hit your 5-hour limit")],
      [refusee, enErreur("You've hit your 5-hour limit")],
      [enErreur("You've hit your 5-hour limit", 429)],
      [assistant("billing_error"), enErreur("You've hit your 5-hour limit")],
    ]) {
      const f = fauxSdk([{ messages, leve }]);
      const e = await echec(claudeLocal(f.options()).appeler("charte", CHARTE));
      expect(e).toBeInstanceOf(ErreurClaude);
      expect(e).toMatchObject({ definitive: true, quota: true, code: "quota" });
      expect(e.message).toContain("5-hour limit");
      expect(e.message).not.toContain("exited");
      expect(f.vus).toHaveLength(1);
      expect(f.vus[0].ferme).toBe(true);
    }
  });
  test("limite passagère suivie d'une réponse : pas une erreur", async () => {
    const f = fauxSdk([{ messages: [assistant("overloaded"), assistant(), REUSSI] }]);
    expect((await claudeLocal(f.options()).appeler("charte", CHARTE)).texte).toBe('{"ok": true}');
  });
  test("résultat « error_* » : ses raisons ; exception sans résultat : la sienne, puis ce que Claude Code a écrit", async () => {
    const a = fauxSdk([{ messages: [{ type: "result", subtype: "error_during_execution", is_error: true, errors: ["panne interne"], modelUsage: {}, total_cost_usd: 0 }] }]);
    expect(await echec(claudeLocal(a.options()).appeler("charte", CHARTE))).toMatchObject({ definitive: false, code: "claude-code", message: expect.stringContaining("panne interne") });
    const b = fauxSdk([{ leve: new Error("tué") }]);
    expect((await echec(claudeLocal(b.options()).appeler("charte", CHARTE))).message).toContain("tué");
    const c = fauxSdk([{}]);
    expect((await echec(claudeLocal(c.options()).appeler("charte", CHARTE))).message).toContain("aucune réponse");
  });
  test("modèle ou demande refusés : réessayer ne sert à rien", async () => {
    for (const t of ["model_not_found", "invalid_request"]) {
      const f = fauxSdk([{ messages: [assistant(t), enErreur("no such model")] }]);
      expect(await echec(claudeLocal(f.options()).appeler("charte", CHARTE))).toMatchObject({ definitive: true, code: "claude-code" });
    }
  });
  test("Claude Code absent : dit quoi faire, sans rien lancer", async () => {
    const f = fauxSdk([{ messages: [REUSSI] }]);
    expect(await echec(claudeCliClient(f.options({ trouver: () => null })).appeler("charte", CHARTE))).toMatchObject({ definitive: true, code: "claude-absent", message: expect.stringContaining("Installer") });
    expect((await echec(claudeCliClient(f.options({ trouver: () => null, env: { MS_CLAUDE_BIN: "/x" } })).appeler("charte", CHARTE))).message).toContain("MS_CLAUDE_BIN");
    expect(f.vus).toHaveLength(0);
  });
});

describe("connexion", () => {
  const refus = { messages: [assistant("authentication_failed"), enErreur("Not logged in", 401)], leve: new Error("exit 1") };
  test("refusée : un seul nouvel essai avec les réglages de l'utilisateur, retenu s'il passe", async () => {
    const f = fauxSdk([refus, { messages: [REUSSI] }]);
    const c = claudeCliClient(f.options());
    await c.appeler("charte", CHARTE);
    await c.appeler("charte", CHARTE);
    expect(f.vus.map((v) => v.options.settingSources)).toEqual([[], ["user"], ["user"]]);
  });
  test("refusée deux fois : erreur définitive qui dit comment se connecter ; rien n'est retenu", async () => {
    const f = fauxSdk([refus]);
    const memoire = { sources: [] };
    const e = await echec(claudeCliClient(f.options({ memoire })).appeler("charte", CHARTE));
    expect(e).toMatchObject({ definitive: true, code: "claude-connexion" });
    expect(e.message).toContain("claude auth login");
    expect(f.vus).toHaveLength(2);
    expect(memoire.sources).toEqual([]);
  });
  test("compte suspendu ou refusé par son organisation : pas de second essai", async () => {
    const f = fauxSdk([{ messages: [assistant("account_on_hold"), enErreur("on hold")] }]);
    expect(await echec(claudeCliClient(f.options()).appeler("charte", CHARTE))).toMatchObject({ definitive: true, code: "claude-connexion", message: expect.stringContaining("on hold") });
    expect(f.vus).toHaveLength(1);
  });
  test("état : seulement connecté, méthode et abonnement ; ni adresse ni organisation", () => {
    const brut = JSON.stringify({ loggedIn: true, authMethod: "claude.ai", subscriptionType: "max", email: "a@exemple.fr", orgName: "Secret", orgId: "o" });
    expect(lireEtatConnexion(brut)).toEqual({ connecte: true, methode: "claude.ai", abonnement: "max" });
    expect(lireEtatConnexion('{"loggedIn": false, "authMethod": "none"}')).toEqual({ connecte: false });
    expect(lireEtatConnexion("unknown command auth")).toEqual({ connecte: null });
  });
});

describe("binaire", () => {
  const parmi = (...fichiers: string[]) => (f: string) => fichiers.includes(f);
  const paquet = "/ms/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude";
  const telecharge = `/travail/claude-code/${VERSION_CLAUDE_CODE}/claude`;
  const mac = { plateforme: "darwin", arch: "arm64" };
  const env = { MS_CLAUDE_BIN: "/moi/claude", MS_TRAVAIL: "/travail", PATH: "/a:/b" };
  test("ordre : MS_CLAUDE_BIN, paquet du SDK, téléchargé par l'app, PATH", () => {
    const tous = ["/moi/claude", paquet, telecharge, "/b/claude"];
    expect(trouverClaudeCode(env, "/ms", { ...mac, executable: parmi(...tous) })?.source).toBe("MS_CLAUDE_BIN");
    const sans = { ...env, MS_CLAUDE_BIN: undefined };
    expect(trouverClaudeCode(sans, "/ms", { ...mac, executable: parmi(...tous) })).toEqual({ chemin: paquet, source: "sdk" });
    expect(trouverClaudeCode(sans, "/ms", { ...mac, executable: parmi(telecharge, "/b/claude") })).toEqual({ chemin: telecharge, source: "app" });
    expect(trouverClaudeCode(sans, "/ms", { ...mac, executable: parmi("/b/claude") })).toEqual({ chemin: "/b/claude", source: "path" });
    expect(trouverClaudeCode(sans, "/ms", { ...mac, executable: () => false })).toBeNull();
  });
  test("MS_CLAUDE_BIN faux : rien d'autre n'est pris à sa place", () => {
    expect(trouverClaudeCode(env, "/ms", { ...mac, executable: parmi(paquet) })).toBeNull();
  });
  test.skipIf(process.platform === "win32")("commande de connexion : claude du PATH, sinon le chemin entre guillemets", () => {
    expect(commandeConnexion({ chemin: "/b/claude", source: "path" })).toBe("claude auth login");
    expect(commandeConnexion({ chemin: "/x y/claude", source: "app" })).toBe('"/x y/claude" auth login');
    expect(cheminClaudeTelecharge("/travail", "darwin")).toBe(telecharge);
  });
  test("la version épinglée est celle que livre le SDK installé", () => {
    const sdk = JSON.parse(readFileSync(join(RACINE, "node_modules/@anthropic-ai/claude-agent-sdk/package.json"), "utf8"));
    expect(sdk.claudeCodeVersion).toBe(VERSION_CLAUDE_CODE);
  });
});

// Faux binaire : un script shell (Mac, Linux). Jamais le vrai `claude auth login`.
describe.skipIf(process.platform === "win32")("faux binaire", () => {
  const binaire = (corps: string) => { const d = tmp(); const f = join(d, "claude"); writeFileSync(f, `#!/bin/sh\n${corps}\n`); chmodSync(f, 0o755); return { d, f }; };
  test("connexion : la commande du binaire, abonnement ou Console, sans nos secrets ; annulable", async () => {
    const { d, f } = binaire(`echo "$@ [$MS_CLE_ANTHROPIC]" >> "$(dirname "$0")/vus"`);
    const env = { PATH: process.env.PATH, MS_CLE_ANTHROPIC: "secret" };
    expect(await connecterClaudeCode(f, "abonnement", env)).toBe(true);
    expect(await connecterClaudeCode(f, "console", env)).toBe(true);
    expect(readFileSync(join(d, "vus"), "utf8")).toBe("auth login --claudeai []\nauth login --console []\n");
    expect(await connecterClaudeCode(binaire("exit 1").f, "abonnement", env)).toBe(false);
    const a = new AbortController();
    const p = connecterClaudeCode(binaire("exec sleep 30").f, "abonnement", env, { signal: a.signal });
    a.abort();
    expect(await p).toBe(false);
  });
  test("état lu même avec le code 1 (non connecté)", async () => {
    expect(await etatConnexion(binaire(`echo '{"loggedIn": false, "authMethod": "none"}'; exit 1`).f, process.env)).toEqual({ connecte: false });
    expect(await etatConnexion("/nulle/part/claude", process.env)).toEqual({ connecte: null });
  });
  test("vrai SDK, binaire qui échoue ou qui reste ouvert : erreur, et aucun processus laissé", async () => {
    const mort = binaire('echo "panne du binaire" >&2; exit 3');
    const e = await echec(claudeLocal({ env: { PATH: process.env.PATH, MS_CLAUDE_BIN: mort.f }, memoire: { sources: [] } }).appeler("charte", CHARTE));
    expect(e).toMatchObject({ code: "claude-code" });
    // Répond par une erreur, puis ne s'arrête pas de lui-même.
    const r = JSON.stringify(enErreur("limite", 429));
    const tenace = binaire(`echo $$ > "$(dirname "$0")/pid"\nread l\necho '${r}'\nexec sleep 60`);
    const q = await echec(claudeLocal({ env: { PATH: process.env.PATH, MS_CLAUDE_BIN: tenace.f }, memoire: { sources: [] } }).appeler("charte", CHARTE));
    expect(q.code).toBe("quota");
    const pid = Number(readFileSync(join(tenace.d, "pid"), "utf8"));
    const vivant = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (let i = 0; i < 80 && vivant(); i++) await Bun.sleep(100);
    expect(vivant()).toBe(false);
  }, 30_000);
});

describe("le SDK reste dans le moteur local", () => {
  const LECTEUR = { ts: new Bun.Transpiler({ loader: "ts" }), tsx: new Bun.Transpiler({ loader: "tsx" }) };
  /** Tous les modules atteints depuis des points d'entrée (imports statiques et dynamiques, sans les imports de types). */
  function atteints(entrees: string[]) {
    const vus = new Set<string>(), paquets = new Set<string>(), file = [...entrees];
    while (file.length) {
      const f = file.pop()!;
      if (vus.has(f)) continue;
      vus.add(f);
      for (const { path } of LECTEUR[f.endsWith("x") ? "tsx" : "ts"].scanImports(readFileSync(f, "utf8"))) {
        if (!path.startsWith(".")) { paquets.add(path); continue; }
        const base = resolve(dirname(f), path.replace(/\?.*$/, ""));
        const cible = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((x) => /\.tsx?$/.test(x) && existsSync(x));
        if (cible) file.push(cible);
      }
    }
    return { vus, paquets };
  }
  const sources = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (/^(node_modules|dist|public)$/.test(e.name) ? [] : sources(join(d, e.name))) : /\.tsx?$/.test(e.name) && !e.name.startsWith("vite.config") ? [join(d, e.name)] : []);
  const SDK = join(RACINE, "src/claude/sdk.ts");
  test("studio (local et web), page de rendu et service ne l'importent jamais ; le moteur, si", () => {
    for (const d of ["ui", "service/src"]) {
      const { vus, paquets } = atteints(sources(join(RACINE, d)));
      expect(vus.size).toBeGreaterThan(20);
      expect(vus.has(SDK)).toBe(false);
      expect([...paquets].filter((p) => p.startsWith("@anthropic-ai/"))).toEqual([]);
    }
    const moteur = atteints([join(RACINE, "scripts/ms.ts")]);
    expect(moteur.vus.has(SDK)).toBe(true);
    expect(moteur.paquets.has("@anthropic-ai/claude-agent-sdk")).toBe(true);
  });
});
