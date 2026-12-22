import { describe, expect, test } from "bun:test";
import { dureeFilmImages, film, TRANSITION_IMAGES } from "../src/film/schema";
import { ajusterDurees, chiffresNonSources, dureeLecture, motsBannis } from "../src/storyboard/controles";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };

const exemple = {
  da,
  scenes: [
    { type: "ouverture", duree: 2.5, nom: "SaaS Radar" },
    { type: "accroche", duree: 3, lignes: ["Trouver le bon logiciel prend des semaines."] },
    { type: "site", duree: 6, titre: "Chaque outil noté en toute indépendance", capture: "captures/desktop.png", defilement: 0.5 },
    { type: "points", duree: 5, points: [{ titre: "Méthode publique", detail: "Les critères de notation sont publiés." }] },
    { type: "fin", duree: 3.5, marque: "SaaS Radar", phrase: "Comparez avant de payer.", cta: "Essayez sur saasradar.fr" },
  ],
};

describe("schéma du film", () => {
  test("accepte un storyboard complet", () => {
    expect(film.parse(exemple).scenes).toHaveLength(5);
  });

  test("refuse un type de scène inconnu", () => {
    expect(() => film.parse({ ...exemple, scenes: [{ type: "explosion", duree: 2 }] })).toThrow();
  });

  test("refuse un film sans scène de fin", () => {
    expect(() => film.parse({ ...exemple, scenes: exemple.scenes.slice(0, 4) })).toThrow();
  });

  test("la durée totale retire le chevauchement des transitions", () => {
    const f = film.parse(exemple);
    const somme = Math.round((2.5 + 3 + 6 + 5 + 3.5) * 30);
    expect(dureeFilmImages(f, 30)).toBe(somme - 4 * TRANSITION_IMAGES);
  });
});

describe("contrôles du storyboard", () => {
  test("durée de lecture : 0,5 s + 0,3 s par mot", () => {
    expect(dureeLecture("Comparez avant de payer.")).toBeCloseTo(0.5 + 0.3 * 4, 5);
  });

  test("allonge une scène trop courte pour ses textes, et le note", () => {
    const f = film.parse({
      ...exemple,
      scenes: [{ type: "accroche", duree: 2, lignes: ["Trouver le bon logiciel prend des semaines entières."] }, exemple.scenes[4]],
    });
    const { film: ajuste, ajustements } = ajusterDurees(f);
    expect(ajuste.scenes[0].duree).toBeGreaterThanOrEqual(dureeLecture("Trouver le bon logiciel prend des semaines entières.") + 0.35);
    expect(ajustements[0]).toStartWith("scène 1 (accroche)");
  });

  test("la fin tient la somme des lectures de ses lignes, et au moins 2 s pour la dernière", () => {
    const f = film.parse({ ...exemple, scenes: [{ ...exemple.scenes[4], duree: 2.5 }] });
    const { film: ajuste } = ajusterDurees(f);
    const fin = ajuste.scenes[0];
    expect(fin.duree).toBeGreaterThanOrEqual(dureeLecture("SaaS Radar") + dureeLecture("Comparez avant de payer.") + 2);
  });

  test("le rythme ne ramène jamais une scène sous le minimum du schéma", () => {
    const f = film.parse({ ...exemple, scenes: [{ type: "points", duree: 5, points: [{ titre: "Court", detail: "Un mot" }] }, exemple.scenes[4]] });
    const { film: ajuste } = ajusterDurees(f);
    expect(ajuste.scenes[0].duree).toBeGreaterThanOrEqual(3);
    expect(film.safeParse(ajuste).success).toBe(true);
  });

  test("signale un chiffre absent des sources", () => {
    const f = film.parse({ ...exemple, scenes: [{ type: "chiffre", duree: 3, valeur: "1 200", legende: "outils notés" }, exemple.scenes[4]] });
    expect(chiffresNonSources(f, "Annuaire de 450 outils")).toEqual(["1 200"]);
    expect(chiffresNonSources(f, "Plus de 1200 outils notés")).toEqual([]);
  });

  test("signale les mots bannis", () => {
    const f = film.parse({ ...exemple, scenes: [{ type: "accroche", duree: 3, lignes: ["Une solution révolutionnaire."] }, exemple.scenes[4]] });
    expect(motsBannis(f)).toEqual(["révolutionnaire"]);
  });
});

test("le message d'ajustement arrondit la durée de départ (vu au premier usage : « 5.233333333333333 s ramenée à 5.1 s »)", () => {
  const f = film.parse({ ...exemple, scenes: [{ type: "ouverture", duree: 2.5333333333, nom: "SaaS Radar" }, exemple.scenes[4]] });
  const { ajustements } = ajusterDurees(f);
  expect(ajustements[0]).toBe("scène 1 (ouverture) : 2.5 s ramenée à 2.4 s pour le rythme");
});
