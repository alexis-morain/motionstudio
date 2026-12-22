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

// Retour du checker (lot 1.3) : un export du forfait gratuit porte toujours le filigrane ; sur tout échec, rien n'est
// laissé sur le disque.
describe("fin d'un export (filigrane)", () => {
  const { finaliserExport } = require("../src/rendu/exporter") as typeof import("../src/rendu/exporter");
  const fichier = () => { const f = require("node:path").join(require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "ms-export-")), "scene-2.webm"); require("node:fs").writeFileSync(f, "x"); return f; };
  const existe = (f: string) => require("node:fs").existsSync(f);

  test("scène libre en erreur : le filigrane est quand même posé, puis le fichier supprimé", async () => {
    const f = fichier();
    let pose = 0;
    const p = await finaliserExport(f, { filigrane: true, problemes: ["scène libre : boom"], poser: async () => { pose++; return null; }, controler: () => [] });
    expect(pose).toBe(1);
    expect(p).toEqual(["scène libre : boom"]);
    expect(existe(f)).toBe(false);
  });
  test("incrustation qui lève ou contrôle manqué : fichier supprimé, raison rendue", async () => {
    const a = fichier();
    expect(await finaliserExport(a, { filigrane: true, problemes: [], poser: async () => { throw new Error("ffmpeg absent"); }, controler: () => [] })).toEqual(["filigrane impossible : ffmpeg absent"]);
    expect(existe(a)).toBe(false);
    const b = fichier();
    expect(await finaliserExport(b, { filigrane: true, problemes: [], poser: async () => "filigrane absent ou altéré", controler: () => [] })).toEqual(["filigrane absent ou altéré"]);
    expect(existe(b)).toBe(false);
    const c = fichier();
    expect(await finaliserExport(c, { filigrane: true, problemes: [], poser: async () => null, controler: () => { throw new Error("ffprobe"); } }).catch((e) => String(e))).toMatch(/ffprobe/);
    expect(existe(c)).toBe(false);
  });
  test("tout va bien : fichier gardé ; forfait payant : rien n'est incrusté", async () => {
    const f = fichier();
    let pose = 0;
    expect(await finaliserExport(f, { filigrane: false, problemes: [], poser: async () => { pose++; return null; }, controler: () => [] })).toEqual([]);
    expect(pose).toBe(0);
    expect(existe(f)).toBe(true);
  });
});
