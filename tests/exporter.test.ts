import { describe, expect, test } from "bun:test";
import { imagesDeScene } from "../src/rendu/exporter";

describe("exports en plus (lot 5.2)", () => {
  test("images d'une scène seule : de son début à sa transition de sortie, la dernière en entier", () => {
    const f = { scenes: [{ duree: 3 }, { duree: 4 }, { duree: 5 }] };
    expect(imagesDeScene(f, 0)).toEqual([0, 79]);
    expect(imagesDeScene(f, 1)).toEqual([80, 189]);
    expect(imagesDeScene(f, 2)).toEqual([190, 339]);
  });
});

// Retour du checker (lot 1.3) : sur tout échec d'un export, rien n'est laissé sur le disque.
describe("fin d'un export", () => {
  const { finaliserExport } = require("../src/rendu/exporter") as typeof import("../src/rendu/exporter");
  const fichier = () => { const f = require("node:path").join(require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "ms-export-")), "scene-2.webm"); require("node:fs").writeFileSync(f, "x"); return f; };
  const existe = (f: string) => require("node:fs").existsSync(f);

  test("scène libre en erreur : fichier supprimé, sans contrôle", () => {
    const f = fichier();
    let controle = 0;
    expect(finaliserExport(f, { problemes: ["scène libre : boom"], controler: () => { controle++; return []; } })).toEqual(["scène libre : boom"]);
    expect(controle).toBe(0);
    expect(existe(f)).toBe(false);
  });
  test("contrôle manqué ou qui lève : fichier supprimé", () => {
    const a = fichier();
    expect(finaliserExport(a, { problemes: [], controler: () => ["images : 10 au lieu de 12"] })).toEqual(["images : 10 au lieu de 12"]);
    expect(existe(a)).toBe(false);
    const c = fichier();
    expect(() => finaliserExport(c, { problemes: [], controler: () => { throw new Error("ffprobe"); } })).toThrow(/ffprobe/);
    expect(existe(c)).toBe(false);
  });
  test("tout va bien : fichier gardé", () => {
    const f = fichier();
    expect(finaliserExport(f, { problemes: [], controler: () => [] })).toEqual([]);
    expect(existe(f)).toBe(true);
  });
});
