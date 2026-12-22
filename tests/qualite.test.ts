import { describe, expect, test } from "bun:test";
import { dimensionsRendues, echelleQualite, lireQualite } from "../src/rendu/qualite";

describe("qualité d'export", () => {
  test("720p, 1080p et 4K : échelle du rendu Remotion", () => {
    expect(echelleQualite("720p")).toBeCloseTo(2 / 3, 9);
    expect(echelleQualite("1080p")).toBe(1);
    expect(echelleQualite("4k")).toBe(2);
  });

  test("dimensions attendues du MP4, paires, dans chaque format", () => {
    expect(dimensionsRendues("16:9", "720p")).toEqual({ largeur: 1280, hauteur: 720 });
    expect(dimensionsRendues("16:9", "4k")).toEqual({ largeur: 3840, hauteur: 2160 });
    expect(dimensionsRendues("9:16", "720p")).toEqual({ largeur: 720, hauteur: 1280 });
    expect(dimensionsRendues("4:5", "720p")).toEqual({ largeur: 720, hauteur: 900 });
    expect(dimensionsRendues("1:1", "1080p")).toEqual({ largeur: 1080, hauteur: 1080 });
  });

  test("lecture d'une option : 1080p par défaut, valeur inconnue refusée", () => {
    expect(lireQualite(undefined)).toBe("1080p");
    expect(lireQualite("4K")).toBe("4k");
    expect(() => lireQualite("8k")).toThrow(/720p, 1080p ou 4k/);
  });
});
