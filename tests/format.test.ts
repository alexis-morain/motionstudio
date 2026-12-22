import { describe, expect, test } from "bun:test";
import { dimensions, film } from "../src/film/schema";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 5, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

describe("formats", () => {
  test("16:9 par défaut, un format inconnu refusé", () => {
    expect(film.parse({ da, scenes: [fin] }).format).toBe("16:9");
    expect(film.parse({ da, scenes: [fin], format: "4:5" }).format).toBe("4:5");
    expect(() => film.parse({ da, scenes: [fin], format: "3:2" })).toThrow();
  });

  test("dimensions : 1920 x 1080 et 1080 x 1350", () => {
    expect(dimensions("16:9")).toEqual({ largeur: 1920, hauteur: 1080 });
    expect(dimensions("4:5")).toEqual({ largeur: 1080, hauteur: 1350 });
  });
});
