import { describe, expect, test } from "bun:test";
import { formaterPoints, verifierInstallation, type Sondes } from "../src/verifier";

const bonnes: Sondes = {
  versionBun: "1.3.13", programmes: new Set(["ffmpeg", "ffprobe"]), chrome: "/x/chrome-headless-shell",
  claudeCode: { binaire: { chemin: "/b/claude", source: "path" }, connexion: { connecte: true, methode: "claude.ai", abonnement: "max" } },
  env: { MS_CLAUDE: "cli-client" }, bruitagesManquants: [], musiquesManquantes: [], octetsLibres: 50e9, plateforme: "darwin",
};
const avec = (p: Partial<Sondes>): Sondes => ({ ...bonnes, ...p });
const point = (s: Sondes, nom: string) => verifierInstallation(s).find((p) => p.nom.startsWith(nom))!;

test("tout est prêt : aucun point bloquant manquant", () => {
  const pts = verifierInstallation(bonnes);
  expect(pts.every((p) => p.ok)).toBe(true);
  expect(formaterPoints(pts).code).toBe(0);
});

test("Bun trop ancien : bloquant, avec la commande", () => {
  const p = point(avec({ versionBun: "1.2.0" }), "Bun");
  expect(p.ok).toBe(false);
  expect(p.bloquant).toBe(true);
  expect(p.correction).toContain("bun upgrade");
});

test("ffmpeg absent : bloquant, correction propre à la plateforme", () => {
  const s = avec({ programmes: new Set() });
  expect(point(s, "ffmpeg").correction).toContain("brew install ffmpeg");
  expect(point(avec({ ...s, plateforme: "win32" }), "ffmpeg").correction).toContain("winget");
  expect(formaterPoints(verifierInstallation(s)).code).toBe(1);
});

test("Chrome absent : ce n'est pas bloquant, il sera téléchargé, taille annoncée", () => {
  const p = point(avec({ chrome: null }), "Chrome");
  expect(p.ok).toBe(true);
  expect(p.detail).toContain("140 Mo");
});

describe("Chrome de rendu : essai de 5 s", () => {
  const bloque = { ok: false as const, raison: "pas de réponse en 5 s" };
  const repond = { ok: true as const, ms: 260 };
  test("il répond : ✓ avec le temps", () => {
    const p = point(avec({ sondeChrome: repond }), "Chrome");
    expect(p.ok).toBe(true);
    expect(p.detail).toContain("répond");
  });
  test("celui de Remotion bloque, Playwright répond : prêt (✓), le moteur bascule, commande donnée pour gagner l'essai de 5 s", () => {
    const pw = "/cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell";
    const p = point(avec({ sondeChrome: bloque, chromePlaywright: { chemin: pw, sonde: repond } }), "Chrome");
    expect(p.ok).toBe(true);
    expect(p.bloquant).toBe(false);
    expect(p.detail).toContain("pas de réponse en 5 s");
    expect(p.detail).toContain("Playwright");
    expect(p.correction).toBe(`export MS_CHROME=${pw}`);
  });
  test("il bloque sans secours : bloquant, avec l'installation de Playwright", () => {
    const p = point(avec({ sondeChrome: bloque, chromePlaywright: null }), "Chrome");
    expect(p.ok).toBe(false);
    expect(p.bloquant).toBe(true);
    expect(p.correction).toContain("playwright install chromium-headless-shell");
    expect(formaterPoints(verifierInstallation(avec({ sondeChrome: bloque, chromePlaywright: null }))).code).toBe(1);
  });
  test("MS_CHROME posé et bloqué : bloquant (le moteur ne le remplace pas)", () => {
    const p = point(avec({ env: { MS_CLAUDE: "cli-client", MS_CHROME: "/mon/chrome" }, chrome: "/mon/chrome", sondeChrome: bloque, chromePlaywright: { chemin: "/pw", sonde: repond } }), "Chrome");
    expect(p.bloquant).toBe(true);
    expect(p.detail).toContain("MS_CHROME");
  });
});

test("modèle : clé API sans clé, Claude Code absent, MCP", () => {
  const sans = point(avec({ env: { MS_CLAUDE: "cle" } }), "Modèle");
  expect(sans.ok).toBe(false);
  expect(sans.bloquant).toBe(true);
  expect(sans.correction).toContain("MS_CLE_ANTHROPIC");
  const avecCle = point(avec({ env: { MS_CLAUDE: "cle", MS_CLE_ANTHROPIC: "sk" } }), "Modèle");
  expect(avecCle.ok).toBe(true);
  expect(avecCle.detail).toContain("cle");
  const absent = point(avec({ env: {}, claudeCode: null }), "Modèle");
  expect(absent.ok).toBe(false);
  expect(absent.correction).toContain("claude");
  expect(point(avec({ env: { MS_CLAUDE: "mcp" } }), "Modèle").ok).toBe(true);
});

test("Claude Code : binaire et connexion, avec la commande qui corrige", () => {
  const binaire = { chemin: "/b/claude", source: "path" as const };
  const pret = point(bonnes, "Modèle");
  expect(pret.detail).toBe("branche « cli-client », Claude Code trouvé dans le PATH, connecté (claude.ai, abonnement max)");
  const horsLigne = point(avec({ claudeCode: { binaire, connexion: { connecte: false } } }), "Modèle");
  expect(horsLigne).toMatchObject({ ok: false, bloquant: true });
  expect(horsLigne.detail).toContain("pas connecté");
  expect(horsLigne.correction).toContain("claude auth login (ajouter --console");
  const duSdk = point(avec({ claudeCode: { binaire: { chemin: "/ms/node_modules/x/claude", source: "sdk" }, connexion: { connecte: false } } }), "Modèle");
  expect(duSdk.correction).toContain('"/ms/node_modules/x/claude" auth login');
  const illisible = point(avec({ claudeCode: { binaire, connexion: { connecte: null } } }), "Modèle");
  expect(illisible.ok).toBe(true);
  expect(illisible.detail).toContain("impossible à lire");
  const faux = point(avec({ env: { MS_CLAUDE_BIN: "/faux" }, claudeCode: null }), "Modèle");
  expect(faux.ok).toBe(false);
  expect(faux.correction).toContain("MS_CLAUDE_BIN");
  // Une autre branche ne regarde pas Claude Code.
  expect(point(avec({ env: { MS_CLAUDE: "mcp" }, claudeCode: null }), "Modèle").ok).toBe(true);
});

test("modèle d'IA : fournisseur sans clé, ChatGPT pas connecté, et toutes les voies proposées sans branche", () => {
  const f = point(avec({ env: { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai" } }), "Modèle");
  expect(f.nom).toBe("Modèle d'IA");
  expect(f.ok).toBe(false);
  expect(f.correction).toContain("MS_CLE_OPENAI");
  expect(f.correction).toContain("ms.ts modeles");
  const c = point(avec({ env: { MS_CLAUDE: "chatgpt" } }), "Modèle");
  expect(c.ok).toBe(false);
  expect(c.correction).toContain("connecter chatgpt");
  expect(point(avec({ env: { MS_CLAUDE: "chatgpt" }, chatgptConnecte: true }), "Modèle").ok).toBe(true);
  const rien = point(avec({ env: {}, claudeCode: null }), "Modèle");
  for (const v of ["cli-client", "chatgpt", "MS_FOURNISSEUR"]) expect(rien.correction).toContain(v);
});

test("bruitages et musiques manquants : signalés, jamais bloquants", () => {
  const s = avec({ bruitagesManquants: ["clic.wav"], musiquesManquantes: ["daily-beetle.mp3"] });
  expect(point(s, "Bruitages").ok).toBe(false);
  expect(point(s, "Bruitages").correction).toContain("scripts/bruitages.ts");
  expect(point(s, "Musiques").correction).toContain("scripts/musiques.ts");
  expect(formaterPoints(verifierInstallation(s)).code).toBe(0);
});

test("disque : moins de 2 Go libres est bloquant", () => {
  const p = point(avec({ octetsLibres: 1e9 }), "Disque");
  expect(p.ok).toBe(false);
  expect(p.bloquant).toBe(true);
});

test("une ligne par point, ✓ ou ✗, et la correction sur la ligne suivante", () => {
  const { texte } = formaterPoints(verifierInstallation(avec({ programmes: new Set() })));
  expect(texte).toMatch(/✓ Bun/);
  expect(texte).toMatch(/✗ ffmpeg/);
  expect(texte).toContain("→ brew install ffmpeg");
});
