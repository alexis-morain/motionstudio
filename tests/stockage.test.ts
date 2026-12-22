// Interface de stockage des projets (lot W3) : même contrat pour la mémoire et le disque (OPFS : même contrat joué
// dans Chrome par tests/studio-web.test.ts).
import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stockageDisque } from "../src/stockage/disque";
import { copierProjet, lireJson, lireTexte, stockageMemoire, verifierChemin, type Stockage } from "../src/stockage/stockage";

export async function contrat(s: Stockage) {
  expect(await s.projets()).toEqual([]);
  expect(await s.lister("film-a")).toEqual([]);
  expect(await s.lire("film-a", "storyboard.json")).toBeNull();
  await s.ecrire("film-a", "storyboard.json", '{"a":1}');
  await s.ecrire("film-a", "voix/01.wav", new Uint8Array([1, 2, 3]));
  await s.ecrire("film-a", "captures/desktop.png", new Blob([new Uint8Array(10)]));
  await s.ecrire("film-b", "x.txt", "b");
  expect(await s.projets()).toEqual(["film-a", "film-b"]);
  expect((await s.lister("film-a")).map((f) => [f.chemin, f.taille])).toEqual([["captures/desktop.png", 10], ["storyboard.json", 7], ["voix/01.wav", 3]]);
  expect(await lireJson(s, "film-a", "storyboard.json")).toEqual({ a: 1 });
  expect([...new Uint8Array(await (await s.lire("film-a", "voix/01.wav"))!.arrayBuffer())]).toEqual([1, 2, 3]);
  await s.ecrire("film-a", "storyboard.json", "{}");
  expect(await lireTexte(s, "film-a", "storyboard.json")).toBe("{}");
  await s.supprimer("film-a", "voix/01.wav");
  await s.supprimer("film-a", "absent.txt");
  expect((await s.lister("film-a")).map((f) => f.chemin)).toEqual(["captures/desktop.png", "storyboard.json"]);
  await copierProjet(s, "film-a", s, "film-c", (c) => !c.startsWith("captures/"));
  expect((await s.lister("film-c")).map((f) => f.chemin)).toEqual(["storyboard.json"]);
  await s.supprimer("film-a");
  expect(await s.projets()).toEqual(["film-b", "film-c"]);
  for (const c of ["../x", "a/../../x", "/etc/passwd", "a//b", "a\\b", "c:x", ""]) await expect(s.ecrire("film-b", c, "x")).rejects.toThrow(/chemin refusé/);
  for (const p of ["..", "A", "-x", "a/b", ""]) await expect(s.lire(p, "x")).rejects.toThrow(/projet refusé/);
}

describe("stockage", () => {
  test("mémoire", async () => { await contrat(stockageMemoire()); });
  test("disque", async () => { await contrat(stockageDisque(mkdtempSync(join(tmpdir(), "ms-stockage-")))); });
  test("disque : lien qui sort du projet refusé, dossiers cachés ignorés", async () => {
    const r = mkdtempSync(join(tmpdir(), "ms-stockage-"));
    mkdirSync(join(r, "film-a"));
    mkdirSync(join(r, ".corbeille"));
    writeFileSync(join(r, "secret.txt"), "s");
    symlinkSync(join(r, "secret.txt"), join(r, "film-a", "lien.txt"));
    const s = stockageDisque(r);
    expect(await s.projets()).toEqual(["film-a"]);
    expect(await s.lire("film-a", "lien.txt")).toBeNull();
    await expect(s.ecrire("film-a", "lien.txt", "x")).rejects.toThrow(/chemin refusé/);
  });
  test("verifierChemin", () => {
    expect(verifierChemin("libres/03-a.tsx")).toBe("libres/03-a.tsx");
    expect(() => verifierChemin("a/./b")).toThrow();
  });
});
