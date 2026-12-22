// rendu.json : le temps de calcul du rendu s'appelle secondesDeCalcul ; les anciens fichiers (« secondes ») se lisent encore.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lireFicheRendu } from "../src/rendu/fiche";
import { archiverRendu, listerVersions } from "../src/rendu/versions";

describe("fiche de rendu", () => {
  test("ancien champ « secondes » lu comme secondesDeCalcul, et retiré", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-fiche-"));
    writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "16:9", secondes: "12.0", problemes: [] }));
    const r = lireFicheRendu(join(d, "rendu.json"))!;
    expect(r.secondesDeCalcul).toBe("12.0");
    expect("secondes" in r).toBe(false);
  });
  test("nouveau champ lu tel quel ; fichier absent : null", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-fiche-"));
    writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "9:16", secondesDeCalcul: "8.4", problemes: [] }));
    expect(lireFicheRendu(join(d, "rendu.json"))!.secondesDeCalcul).toBe("8.4");
    expect(lireFicheRendu(join(d, "absent.json"))).toBeNull();
  });
  test("les versions lisent les deux noms", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-fiche-"));
    writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "16:9", secondes: "12.0" }));
    archiverRendu(d);
    writeFileSync(join(d, "rendu.json"), JSON.stringify({ format: "16:9", secondesDeCalcul: "9.1" }));
    archiverRendu(d);
    expect(listerVersions(d).map((v) => v.secondesDeCalcul)).toEqual(["9.1", "12.0"]);
  });
});
