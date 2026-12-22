import { describe, expect, test } from "bun:test";
import { preparerFilm } from "../src/rendu/preparer";
import { tailleTitre } from "../src/scenes/taille";
import { film } from "../src/film/schema";
import { chiffresNonSources } from "../src/storyboard/controles";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 2.5, marque: "SaaS Radar", phrase: "Comparez avant de payer.", cta: "Essayez sur saasradar.fr" };

describe("préparation d'un storyboard avant rendu", () => {
  test("applique les durées de lecture à un storyboard édité à la main", () => {
    const { film: f, ajustements } = preparerFilm({ da, scenes: [fin] });
    expect(f.scenes[0].duree).toBeGreaterThan(2.5);
    expect(ajustements).toHaveLength(1);
  });

  test("refuse un storyboard invalide avec un message lisible, sans trace technique", () => {
    expect(() => preparerFilm({ da: { ...da, fond: "bleu" }, scenes: [fin] })).toThrow(/storyboard\.json invalide[\s\S]*da\.fond/);
  });
});

describe("taille des titres", () => {
  test("garde la taille de base quand le plus long mot tient dans la colonne", () => {
    expect(tailleTitre("Des outils notés", 64, 470)).toBe(64);
  });

  test("réduit la taille pour qu'un mot long tienne dans la colonne", () => {
    const t = tailleTitre("Anticonstitutionnellement", 64, 470);
    expect(t).toBeLessThan(64);
    expect(t * 0.6 * "Anticonstitutionnellement".length).toBeLessThanOrEqual(470);
  });

  test("réduit un nom de marque trop long pour la largeur", () => {
    expect(tailleTitre("Une marque au nom vraiment très très long", 112, 1600, true)).toBeLessThan(112);
  });
});

describe("chiffres sourcés", () => {
  test("un décimal n'est pas confondu avec l'entier de mêmes chiffres", () => {
    const f = film.parse({ da, scenes: [{ type: "chiffre", duree: 3, valeur: "1,4", legende: "million de visites" }, { ...fin, duree: 6 }] });
    expect(chiffresNonSources(f, "14 chambres")).toEqual(["1,4"]);
    expect(chiffresNonSources(f, "1,4 million de visites")).toEqual([]);
  });

  test("les séparateurs de milliers restent acceptés", () => {
    const f = film.parse({ da, scenes: [{ type: "chiffre", duree: 3, valeur: "2 000", legende: "décideurs" }, { ...fin, duree: 6 }] });
    expect(chiffresNonSources(f, "2000 décideurs")).toEqual([]);
    expect(chiffresNonSources(f, "2.000 décideurs")).toEqual([]);
  });

  test("deux nombres voisins dans la source ne fusionnent pas", () => {
    const f = film.parse({ da, scenes: [{ type: "chiffre", duree: 3, valeur: "572", legende: "photos" }, { ...fin, duree: 6 }] });
    expect(chiffresNonSources(f, "Mauritanie 2019 572 photos")).toEqual([]);
  });
});
