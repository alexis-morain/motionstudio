import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cheminClaudeTelecharge, dossierClaudeCode, trouverClaudeCode } from "../src/claude/claude-code";
import { CHROME, CLAUDE_CODE, MODELE_WHISPER, archiveChrome, installerClaudeCode, telechargerVerifie, trouverChrome } from "../src/installer";

const TMP = mkdtempSync(join(tmpdir(), "ms-installer-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

// Lot 0.3 : ce que l'app installe au premier lancement, dans son dossier de données.
describe("Chrome de Remotion", () => {
  test("trouvé là où il est installé sous le dossier de travail (node_modules/.remotion ou .remotion)", () => {
    const d = join(TMP, "travail");
    const exe = join(d, ".remotion/chrome-headless-shell/158.0.8127.2-remotion-v3/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell");
    mkdirSync(join(exe, ".."), { recursive: true });
    writeFileSync(exe, "");
    chmodSync(exe, 0o755);
    expect(trouverChrome(d, "darwin")).toBe(exe);
    expect(trouverChrome(join(TMP, "vide"), "darwin")).toBeNull();
  });

  test("sous Windows : chrome-headless-shell.exe", () => {
    const d = join(TMP, "travail-win");
    const exe = join(d, "node_modules/.remotion/chrome-headless-shell/158/win64/chrome-headless-shell-win64/chrome-headless-shell.exe");
    mkdirSync(join(exe, ".."), { recursive: true });
    writeFileSync(exe, "");
    expect(trouverChrome(d, "win32")).toBe(exe);
  });

  // Retour du checker : l'archive de Chrome est épinglée (adresse HTTPS et SHA-256) par plateforme, comme les
  // programmes embarqués, au lieu de faire confiance au téléchargement de Remotion.
  test("archive épinglée par plateforme : adresse HTTPS, SHA-256, version de Remotion", () => {
    const remotion = readFileSync(join(import.meta.dir, "../node_modules/@remotion/renderer/dist/browser/get-chrome-download-url.js"), "utf8");
    expect(remotion).toContain(`TESTED_VERSION = '${CHROME.version}'`);
    for (const p of ["darwin-arm64", "win32-x64"]) {
      const a = archiveChrome(p);
      expect(a.url).toStartWith("https://");
      expect(a.url).toContain(CHROME.version);
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(() => archiveChrome("linux-arm64")).toThrow(/pas de Chrome épinglé/);
  });
});

const contenu = new TextEncoder().encode("modèle whisper factice ".repeat(1000));
const empreinte = new Bun.CryptoHasher("sha256").update(contenu).digest("hex");
const reponse = (corps: Uint8Array, statut = 200, entetes: Record<string, string> = {}) =>
  new Response(statut >= 300 && statut < 400 ? null : new Blob([corps]), { status: statut, headers: { "content-length": String(corps.length), ...entetes } });
const fauxFetch = (corps: Uint8Array, statut = 200) => (async () => reponse(corps, statut)) as unknown as typeof fetch;

describe("téléchargement vérifié (modèle whisper, Chrome)", () => {
  test("modèle whisper épinglé en SHA-256, adresse HTTPS", () => {
    expect(MODELE_WHISPER.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(MODELE_WHISPER.url).toStartWith("https://");
  });

  test("écrit le fichier, rend la progression jusqu'à 1, et rien d'autre que le fichier final", async () => {
    const sortie = join(TMP, "modeles/ggml-small.bin");
    const progres: number[] = [];
    await telechargerVerifie({ url: "https://exemple/ggml-small.bin", sortie, sha256: empreinte, fetch: fauxFetch(contenu), progres: (p) => progres.push(p) });
    expect(readFileSync(sortie)).toEqual(Buffer.from(contenu));
    expect(progres.at(-1)).toBe(1);
    expect(progres.every((p, i) => i === 0 || p >= progres[i - 1])).toBe(true);
    expect(existsSync(`${sortie}.part`)).toBe(false);
  });

  test("empreinte fausse : refusé, rien n'est gardé", async () => {
    const sortie = join(TMP, "modeles/faux.bin");
    await expect(telechargerVerifie({ url: "https://exemple/x", sortie, sha256: "0".repeat(64), fetch: fauxFetch(contenu) })).rejects.toThrow(/empreinte/);
    expect(existsSync(sortie)).toBe(false);
    expect(existsSync(`${sortie}.part`)).toBe(false);
  });

  test("erreur HTTP : message clair", async () => {
    await expect(telechargerVerifie({ url: "https://exemple/x", sortie: join(TMP, "y.bin"), sha256: empreinte, fetch: fauxFetch(contenu, 404) })).rejects.toThrow(/404/);
  });

  test("déjà là et juste : pas de nouveau téléchargement", async () => {
    const sortie = join(TMP, "modeles/ggml-small.bin");
    let appels = 0;
    const f = (async () => { appels++; return new Response(""); }) as unknown as typeof fetch;
    await telechargerVerifie({ url: "https://exemple/x", sortie, sha256: empreinte, fetch: f });
    expect(appels).toBe(0);
  });

  test("HTTPS imposé : adresse http refusée, redirection vers http refusée, redirection https suivie", async () => {
    await expect(telechargerVerifie({ url: "http://exemple/x", sortie: join(TMP, "h1.bin"), sha256: empreinte, fetch: fauxFetch(contenu) })).rejects.toThrow(/HTTPS/);
    const versHttp = (async () => reponse(new Uint8Array(), 302, { location: "http://miroir.exemple/x" })) as unknown as typeof fetch;
    await expect(telechargerVerifie({ url: "https://exemple/x", sortie: join(TMP, "h2.bin"), sha256: empreinte, fetch: versHttp })).rejects.toThrow(/HTTPS/);
    const vus: string[] = [];
    const versHttps = (async (u: string, init?: RequestInit) => {
      vus.push(String(u));
      expect(init?.redirect).toBe("manual");
      return String(u).includes("miroir") ? reponse(contenu) : reponse(new Uint8Array(), 302, { location: "https://miroir.exemple/x" });
    }) as unknown as typeof fetch;
    await telechargerVerifie({ url: "https://exemple/x", sortie: join(TMP, "h3.bin"), sha256: empreinte, fetch: versHttps });
    expect(vus).toEqual(["https://exemple/x", "https://miroir.exemple/x"]);
    expect(readFileSync(join(TMP, "h3.bin"))).toEqual(Buffer.from(contenu));
  });

  test("reprise d'un téléchargement coupé par Range ; serveur sans Range : tout est repris de zéro", async () => {
    const sortie = join(TMP, "reprise.bin");
    writeFileSync(`${sortie}.part`, contenu.slice(0, 5000));
    let plage = "";
    const avecRange = (async (_u: string, init?: RequestInit) => {
      plage = new Headers(init?.headers).get("range") ?? "";
      return reponse(contenu.slice(5000), 206, { "content-range": `bytes 5000-${contenu.length - 1}/${contenu.length}` });
    }) as unknown as typeof fetch;
    await telechargerVerifie({ url: "https://exemple/x", sortie, sha256: empreinte, fetch: avecRange });
    expect(plage).toBe("bytes=5000-");
    expect(readFileSync(sortie)).toEqual(Buffer.from(contenu));

    const sortie2 = join(TMP, "reprise2.bin");
    writeFileSync(`${sortie2}.part`, contenu.slice(0, 5000));
    await telechargerVerifie({ url: "https://exemple/x", sortie: sortie2, sha256: empreinte, fetch: fauxFetch(contenu) });
    expect(readFileSync(sortie2)).toEqual(Buffer.from(contenu));
  });
});

// Claude Code téléchargé par l'app (23/12) : archive npm d'Anthropic, vérifiée avant d'être ouverte. Aucun appel réseau ici.
describe("Claude Code de l'app", () => {
  /** Archive de la même forme que celle de npm (package/claude, package/LICENSE.md…). */
  function archive(programme: string | null) {
    const d = mkdtempSync(join(TMP, "npm-"));
    mkdirSync(join(d, "package"));
    writeFileSync(join(d, "package/LICENSE.md"), "licence d'Anthropic");
    if (programme) writeFileSync(join(d, "package", programme), "#!/bin/sh\nexit 0\n");
    expect(Bun.spawnSync(["tar", "-czf", "a.tgz", "package"], { cwd: d }).exitCode).toBe(0);
    const corps = new Uint8Array(readFileSync(join(d, "a.tgz")));
    return { corps, sha512: new Bun.CryptoHasher("sha512").update(corps).digest("base64") };
  }
  const URL_NPM = "https://exemple/claude.tgz";
  const jamais = (async () => { throw new Error("aucun téléchargement attendu"); }) as unknown as typeof fetch;

  test("épinglé par plateforme : registre npm, version du SDK, empreintes de bun.lock", () => {
    const verrou = readFileSync(join(import.meta.dir, "../bun.lock"), "utf8");
    const version = JSON.parse(readFileSync(join(import.meta.dir, "../package.json"), "utf8")).dependencies["@anthropic-ai/claude-agent-sdk"];
    expect(Object.keys(CLAUDE_CODE)).toEqual(["darwin-arm64", "win32-x64"]);
    for (const [p, a] of Object.entries(CLAUDE_CODE)) {
      expect(a.url).toBe(`https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk-${p}/-/claude-agent-sdk-${p}-${version}.tgz`);
      const ligne = verrou.split("\n").find((l) => l.includes(`"@anthropic-ai/claude-agent-sdk-${p}@${version}"`));
      expect(ligne).toContain(`sha512-${a.sha512}`);
    }
  });

  test("installé, exécutable, trouvé par le moteur ; licence gardée, archive et anciennes versions retirées", async () => {
    const travail = join(TMP, "claude-ok");
    mkdirSync(join(dossierClaudeCode(travail), "2.0.0"), { recursive: true });
    const { corps, sha512 } = archive("claude");
    const progres: number[] = [];
    const f = await installerClaudeCode((p) => progres.push(p), travail, "darwin-arm64", { archive: { url: URL_NPM, sha512 }, fetch: fauxFetch(corps) });
    expect(f).toBe(cheminClaudeTelecharge(travail, "darwin"));
    // Droit d'exécution Unix : Windows n'en a pas (le flux Windows joue aussi ce test).
    if (process.platform !== "win32") expect(statSync(f).mode & 0o111).not.toBe(0);
    expect(readFileSync(join(f, "../LICENSE.md"), "utf8")).toBe("licence d'Anthropic");
    expect(readdirSync(dossierClaudeCode(travail))).toHaveLength(1);
    expect(progres.at(-1)).toBe(1);
    expect(progres.filter((p) => p === 1)).toHaveLength(1);
    expect(trouverClaudeCode({ MS_TRAVAIL: travail, PATH: "" }, "/nulle/part", { plateforme: "darwin", arch: "arm64" })).toEqual({ chemin: f, source: "app" });
    // déjà là : rien n'est retéléchargé
    expect(await installerClaudeCode(() => {}, travail, "darwin-arm64", { fetch: jamais })).toBe(f);
  });

  test("Windows : claude.exe", async () => {
    const travail = join(TMP, "claude-win"), { corps, sha512 } = archive("claude.exe");
    const f = await installerClaudeCode(() => {}, travail, "win32-x64", { archive: { url: URL_NPM, sha512 }, fetch: fauxFetch(corps) });
    expect(f).toEndWith("claude.exe");
    expect(existsSync(f)).toBe(true);
  });

  test("échec fermé : empreinte fausse, archive illisible ou sans programme, plateforme non épinglée", async () => {
    const travail = join(TMP, "claude-ko"), bonne = archive("claude"), vide = archive(null);
    const illisible = new TextEncoder().encode("pas une archive");
    const essai = (corps: Uint8Array, sha512: string) => installerClaudeCode(() => {}, travail, "darwin-arm64", { archive: { url: URL_NPM, sha512 }, fetch: fauxFetch(corps) });
    await expect(essai(bonne.corps, vide.sha512)).rejects.toThrow(/empreinte/);
    await expect(essai(illisible, new Bun.CryptoHasher("sha512").update(illisible).digest("base64"))).rejects.toThrow(/illisible/);
    await expect(essai(vide.corps, vide.sha512)).rejects.toThrow(/sans son programme/);
    expect(readdirSync(dossierClaudeCode(travail))).toEqual([]);
    await expect(installerClaudeCode(() => {}, travail, "linux-riscv64", { fetch: jamais })).rejects.toThrow(/pas de Claude Code épinglé/);
  });
});
