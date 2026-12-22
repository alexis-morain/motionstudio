import { describe, expect, test } from "bun:test";
import { choisirPalette, contraste, versHex } from "../src/etude/couleurs";

describe("conversion des couleurs CSS calculées", () => {
  test("rgb et rgba opaques donnent un hexadécimal", () => {
    expect(versHex("rgb(255, 90, 31)")).toBe("#ff5a1f");
    expect(versHex("rgba(0, 0, 0, 1)")).toBe("#000000");
  });

  test("une couleur transparente ou illisible est ignorée", () => {
    expect(versHex("rgba(0, 0, 0, 0)")).toBeNull();
    expect(versHex("transparent")).toBeNull();
    expect(versHex("bleu")).toBeNull();
  });
});

describe("contraste WCAG", () => {
  test("noir sur blanc vaut 21", () => {
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });
  test("même couleur vaut 1", () => {
    expect(contraste("#777777", "#777777")).toBeCloseTo(1, 5);
  });
});

describe("choix de la palette d'un site", () => {
  test("fond de la page, texte des titres, accent le plus fréquent des boutons", () => {
    const p = choisirPalette({
      fonds: ["rgb(251, 248, 241)"],
      titres: ["rgb(29, 20, 16)", "rgb(29, 20, 16)"],
      accents: ["rgb(255, 90, 31)", "rgb(255, 90, 31)", "rgb(17, 17, 17)", "rgb(240, 240, 240)"],
    });
    expect(p).toEqual({ fond: "#fbf8f1", texte: "#1d1410", accent: "#ff5a1f" });
  });

  test("sans fond lisible, repli sur le blanc", () => {
    const p = choisirPalette({ fonds: ["rgba(0, 0, 0, 0)"], titres: ["rgb(0, 0, 0)"], accents: ["rgb(0, 102, 255)"] });
    expect(p.fond).toBe("#ffffff");
  });

  test("un texte trop pâle sur le fond est remplacé par un texte lisible", () => {
    const p = choisirPalette({ fonds: ["rgb(255, 255, 255)"], titres: ["rgb(200, 200, 200)"], accents: [] });
    expect(contraste(p.texte, p.fond)).toBeGreaterThanOrEqual(4.5);
  });

  test("sans accent saturé, l'accent reprend la couleur du texte", () => {
    const p = choisirPalette({ fonds: ["rgb(255, 255, 255)"], titres: ["rgb(20, 20, 20)"], accents: ["rgb(240, 240, 240)"] });
    expect(p.accent).toBe(p.texte);
  });
});

import { fondDuLogo } from "../src/etude/couleurs";

describe("fond du logo", () => {
  const palette = { fond: "#e9e5e2", texte: "#222733", accent: "#b24a25" };
  test("un logo blanc sur fond clair reçoit une pastille de la couleur du texte", () => {
    expect(fondDuLogo("#fafafa", palette)).toBe("#222733");
  });
  test("un logo sombre sur fond clair n'en a pas besoin", () => {
    expect(fondDuLogo("#1a1a1a", palette)).toBeNull();
  });
  test("couleur du logo inconnue (SVG) : pas de pastille", () => {
    expect(fondDuLogo(null, palette)).toBeNull();
  });
});

describe("accent : une couleur franche, pas un sombre ou un pâle", () => {
  test("un brun très sombre fréquent ne bat pas l'orange de la marque", () => {
    const p = choisirPalette({
      fonds: ["rgb(255, 253, 249)"],
      titres: ["rgb(28, 20, 16)"],
      accents: [...Array(30).fill("rgb(28, 20, 16)"), ...Array(4).fill("rgb(255, 91, 46)")],
    });
    expect(p.accent).toBe("#ff5b2e");
  });
});
