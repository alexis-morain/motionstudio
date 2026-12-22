import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { ajusterDurees, citationsNonSources, dureeLecture } from "../src/storyboard/controles";
import { assembler } from "../src/storyboard/generer";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 5, marque: "SaaS Radar", phrase: "Comparez avant de payer.", cta: "Essayez sur saasradar.fr" };

describe("scènes v2", () => {
  test("site avec étiquettes, sections, citation, accroche avec mot-clé", () => {
    const f = film.parse({
      da,
      scenes: [
        { type: "accroche", duree: 2.5, lignes: ["Trouver le bon outil."], motCle: "bon outil" },
        { type: "site", duree: 5, titre: "Chaque outil noté", capture: "captures/desktop.png", defilement: 0.5, etiquettes: ["Méthode publique", "Sponsoring signalé"] },
        { type: "sections", duree: 4, titre: "Tout est sur la page", cartes: [{ image: "captures/section-1.png", legende: "Les catégories" }, { image: "captures/section-2.png", legende: "Les avis" }] },
        { type: "citation", duree: 4, texte: "Un annuaire honnête.", auteur: "Claire M." },
        fin,
      ],
    });
    expect(f.scenes).toHaveLength(5);
  });

  test("refuse un mot-clé absent de l'accroche", () => {
    expect(() => film.parse({ da, scenes: [{ type: "accroche", duree: 2.5, lignes: ["Trouver le bon outil."], motCle: "logiciel" }, fin] })).toThrow();
  });
});

describe("rythme", () => {
  test("raccourcit une scène de texte trop longue : lecture + 1 s au plus", () => {
    const f = film.parse({ da, scenes: [{ type: "accroche", duree: 7, lignes: ["Trouver le bon outil."] }, fin] });
    const { film: a } = ajusterDurees(f);
    const lecture = 0.35 + dureeLecture("Trouver le bon outil.");
    expect(a.scenes[0].duree).toBeLessThanOrEqual(Math.ceil((lecture + 1) * 10) / 10);
    expect(a.scenes[0].duree).toBeGreaterThanOrEqual(lecture);
  });

  test("les étiquettes posées sur la capture ne comptent pas comme des phrases à lire", () => {
    const f = film.parse({ da, scenes: [{ type: "site", duree: 5, titre: "Chaque outil noté", capture: "c.png", defilement: 0.5,
      etiquettes: ["Méthode publique et ouverte", "Sponsoring toujours signalé", "Liens affiliés indiqués"] }, fin] });
    expect(ajusterDurees(f).film.scenes[0].duree).toBe(5);
  });

  test("une démonstration de site tient entre 4 et 5,5 s", () => {
    const f = film.parse({ da, scenes: [{ type: "site", duree: 9, titre: "Titre", capture: "c.png", defilement: 0.5 }, fin] });
    expect(ajusterDurees(f).film.scenes[0].duree).toBe(5.5);
  });
});

describe("citations sourcées", () => {
  const f = film.parse({ da, scenes: [{ type: "citation", duree: 4, texte: "Posé en quatre jours, sans une trace.", auteur: "Claire M." }, fin] });
  test("acceptée si elle figure mot pour mot sur le site (espaces et guillemets près)", () => {
    expect(citationsNonSources(f, "« Posé en quatre   jours, sans une trace. » Claire M.")).toEqual([]);
  });
  test("refusée si elle est reformulée", () => {
    expect(citationsNonSources(f, "Posé en 4 jours sans trace")).toEqual(["Posé en quatre jours, sans une trace."]);
  });
});

describe("assemblage v2", () => {
  test("les cartes désignent une section de l'étude par son numéro", () => {
    const etude = {
      palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" },
      police: null,
      logo: null,
      captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
      sections: [{ titre: "A", image: "captures/section-1.png" }, { titre: "B", image: "captures/section-2.png" }],
    };
    const f = assembler(etude, {
      scenes: [{ type: "sections", duree: 4, titre: "T", cartes: [{ image: 2, legende: "B" }, { image: 1, legende: "A" }] }, fin],
    });
    expect(f.scenes[0]).toMatchObject({ cartes: [{ image: "captures/section-2.png" }, { image: "captures/section-1.png" }] });
  });
});
