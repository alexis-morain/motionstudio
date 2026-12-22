import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archiverRendu, listerVersions, revenirAVersion } from "../src/rendu/versions";
import { annulerDerniere } from "../src/storyboard/demande";

const sb = (titre: string) => JSON.stringify({ da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
  scenes: [{ type: "fin", duree: 5, marque: titre, phrase: "Une phrase courte.", cta: "Allez sur m.fr" }] });

describe("versions des rendus (lot 5.5)", () => {
  test("chaque rendu est archivé avec son storyboard ; revenir à une version, puis annuler ce retour", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-versions-"));
    writeFileSync(join(d, "storyboard.json"), sb("Premier"));
    writeFileSync(join(d, "film.mp4"), "mp4-1");
    writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "16:9", qualite: "1080p", secondes: "12.0" }));
    expect(archiverRendu(d)).toBe(1);
    writeFileSync(join(d, "storyboard.json"), sb("Second"));
    expect(archiverRendu(d)).toBe(2);
    expect(listerVersions(d).map((v) => [v.n, v.format])).toEqual([[2, "16:9"], [1, "16:9"]]);
    revenirAVersion(d, 1);
    expect(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")).scenes[0].marque).toBe("Premier");
    annulerDerniere(d);
    expect(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")).scenes[0].marque).toBe("Second");
    expect(() => revenirAVersion(d, 9)).toThrow(/introuvable/);
  });
});
