import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { ajusterDurees, textesDeScene } from "../src/storyboard/controles";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 6, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };
const video = { type: "video", duree: 6, titre: "Le produit en action", fichier: "videos/demo.mp4", debut: 2, zoom: 1.2 };

describe("scène vidéo (enregistrement d'écran)", () => {
  test("acceptée avec un extrait, un zoom et un titre", () => {
    expect(film.parse({ da, scenes: [video, fin] }).scenes[0]).toMatchObject({ type: "video", debut: 2, zoom: 1.2 });
  });

  test("zoom borné entre 1 et 1,8, début positif", () => {
    expect(() => film.parse({ da, scenes: [{ ...video, zoom: 3 }, fin] })).toThrow();
    expect(() => film.parse({ da, scenes: [{ ...video, debut: -1 }, fin] })).toThrow();
  });

  test("le titre se lit, la démonstration tient de 3 à 12 s", () => {
    const f = film.parse({ da, scenes: [{ ...video, duree: 20 }, fin] });
    expect(textesDeScene(f.scenes[0])).toEqual(["Le produit en action"]);
    expect(ajusterDurees(f).film.scenes[0].duree).toBe(12);
  });
});
