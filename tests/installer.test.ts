import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHROME, MODELE_WHISPER, archiveChrome, telechargerVerifie, trouverChrome } from "../src/installer";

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
