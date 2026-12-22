// Export et import d'un projet en zip (lot W3) : aller-retour, lecture d'un zip compressé par l'outil du système,
// chemins dangereux refusés.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, ecrireZip, lireZip, sansDossierRacine } from "../src/stockage/zip";

const enc = (t: string) => new TextEncoder().encode(t);

// Outil zip du système : zip(1) et unzip(1) sur Mac et Linux ; sous Windows, qui n'en a pas, le tar du système
// (bsdtar, livré avec Windows 10 et 11) lit et écrit les zips. MS_ZIP_PAR_TAR=1 force tar ailleurs (macOS a le même
// bsdtar : la branche Windows se vérifie sur le Mac).
const parTar = process.platform === "win32" || process.env.MS_ZIP_PAR_TAR === "1";
const zipper = (cwd: string, archive: string, ...chemins: string[]) =>
  Bun.spawnSync(parTar ? ["tar", "-a", "-c", "-f", archive, ...chemins] : ["zip", "-r", "-9", archive, ...chemins], { cwd }).exitCode;
const dezipper = (cwd: string, archive: string, dossier: string) => {
  mkdirSync(join(cwd, dossier), { recursive: true });
  return Bun.spawnSync(parTar ? ["tar", "-x", "-f", archive, "-C", dossier] : ["unzip", "-o", archive, "-d", dossier], { cwd }).exitCode;
};

describe("zip", () => {
  test("crc32 connu", () => { expect(crc32(enc("123456789"))).toBe(0xcbf43926); });

  test("aller-retour, et lisible par l'outil zip du système", async () => {
    const entrees = [{ chemin: "storyboard.json", donnees: enc('{"é":1}') }, { chemin: "voix/01.wav", donnees: new Uint8Array(3000).map((_, i) => i % 251) }];
    const zip = ecrireZip(entrees);
    expect(await lireZip(zip)).toEqual(entrees);
    const d = mkdtempSync(join(tmpdir(), "ms-zip-"));
    writeFileSync(join(d, "p.zip"), new Uint8Array(await zip.arrayBuffer()));
    expect(dezipper(d, "p.zip", "x")).toBe(0);
    expect(readFileSync(join(d, "x/storyboard.json"), "utf8")).toBe('{"é":1}');
  });

  test("zip compressé par l'outil du système, dossier racine retiré", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-zip-"));
    mkdirSync(join(d, "film-a/voix"), { recursive: true });
    writeFileSync(join(d, "film-a/storyboard.json"), "x".repeat(5000));
    writeFileSync(join(d, "film-a/voix/01.wav"), "abc");
    expect(zipper(d, "p.zip", "film-a")).toBe(0);
    const e = sansDossierRacine(await lireZip(new Blob([readFileSync(join(d, "p.zip"))])));
    expect(e.map((x) => [x.chemin, x.donnees.length]).sort()).toEqual([["storyboard.json", 5000], ["voix/01.wav", 3]]);
  });

  test("chemins qui sortent refusés, taille plafonnée", async () => {
    const z = ecrireZip([{ chemin: "a.txt", donnees: enc("x") }]);
    const octets = new Uint8Array(await z.arrayBuffer());
    // Le nom « a.txt » réécrit en « ../a » (même longueur) dans l'en-tête local et le répertoire central.
    const s = new TextDecoder("latin1").decode(octets).replaceAll("a.txt", "../ab");
    const piege = new Uint8Array([...s].map((c) => c.charCodeAt(0)));
    await expect(lireZip(new Blob([piege]))).rejects.toThrow(/chemin refusé/);
    await expect(lireZip(ecrireZip([{ chemin: "a.bin", donnees: new Uint8Array(2000) }]), { maxOctets: 1000 })).rejects.toThrow(/trop lourd/);
    expect(() => ecrireZip([{ chemin: "/etc/x", donnees: enc("x") }])).toThrow(/chemin refusé/);
  });
});

describe("bombe de décompression (retour du checker)", () => {
  test("taille annoncée mensongère : la décompression s'arrête tout de suite, sans gonfler la mémoire", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-zip-"));
    // 400 Mo de zéros compressés (environ 400 Ko), puis la taille annoncée réécrite à 1 octet dans les deux en-têtes.
    writeFileSync(join(d, "zeros.bin"), new Uint8Array(400 * 1024 * 1024));
    expect(zipper(d, "p.zip", "zeros.bin")).toBe(0);
    const o = new Uint8Array(readFileSync(join(d, "p.zip")));
    const v = new DataView(o.buffer);
    for (let i = 0; i < o.length - 4; i++) {
      const sig = v.getUint32(i, true);
      if (sig === 0x04034b50) v.setUint32(i + 22, 1, true);
      if (sig === 0x02014b50) v.setUint32(i + 24, 1, true);
    }
    Bun.gc(true);
    const avant = process.memoryUsage().rss;
    await expect(lireZip(new Blob([o]), { maxOctets: 1024 * 1024 * 1024 })).rejects.toThrow(/abîmé.*plus long que sa taille annoncée/);
    expect((process.memoryUsage().rss - avant) / 1e6).toBeLessThan(100);
  }, 30_000);

  test("taille vraie au-delà du plafond : refusée pendant la décompression", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-zip-"));
    writeFileSync(join(d, "zeros.bin"), new Uint8Array(20 * 1024 * 1024));
    expect(zipper(d, "p.zip", "zeros.bin")).toBe(0);
    await expect(lireZip(new Blob([readFileSync(join(d, "p.zip"))]), { maxOctets: 1024 * 1024 })).rejects.toThrow(/trop lourd/);
  });
});
