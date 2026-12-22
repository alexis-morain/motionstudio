// Suite du premier usage : le storyboard de usage-saasradar-voix a été refusé deux fois pour une étiquette de graphique
// de plus de 24 caractères (« Intelligence Artificielle », libellé du site). Abréviation sûre avant la validation.
import { describe, expect, test } from "bun:test";
import { abregerEtiquette } from "../src/storyboard/abreger";
import { assembler } from "../src/storyboard/generer";

describe("abréviation des étiquettes de graphique", () => {
  test("24 caractères ou moins : inchangée", () => {
    expect(abregerEtiquette("Automatisation & No-code", 24)).toBe("Automatisation & No-code");
  });

  test("sigles d'usage : IA, RH ; « et » devient « & »", () => {
    expect(abregerEtiquette("Intelligence Artificielle", 24)).toBe("IA");
    expect(abregerEtiquette("Gestion des ressources humaines", 24)).toBe("Gestion des RH");
    expect(abregerEtiquette("Ventes et prospection B2B", 24)).toBe("Ventes & prospection B2B");
  });

  test("sinon, le mot le plus long est abrégé avant une voyelle, avec un point", () => {
    const r = abregerEtiquette("Communication et marketing digital", 24);
    expect(r.length).toBeLessThanOrEqual(24);
    expect(r).toMatch(/^Comm\./);
    expect(r).toContain("digital");
  });

  test("jamais un chiffre ni un mot qui en porte ; sans solution, l'étiquette reste (la validation la refuse)", () => {
    const r = abregerEtiquette("Plus de 2 500 outils SaaS testés", 24);
    expect(r).toContain("2 500");
    expect(abregerEtiquette("1234567890 1234567890 12345", 24)).toBe("1234567890 1234567890 12345");
  });

  test("le storyboard est abrégé à l'assemblage, et la note le dit", () => {
    const notes: string[] = [];
    const etude = { palette: { fond: "#ffffff", texte: "#111111", accent: "#3c46be" }, police: null, logo: null, captures: null } as never;
    const sortie = { scenes: [
      { type: "graphique", duree: 5, titre: "Outils par catégorie", forme: "barres", series: [{ etiquette: "Intelligence Artificielle", valeur: 85 }, { etiquette: "Productivité", valeur: 154 }] },
      { type: "fin", duree: 4, marque: "SaaS Radar", phrase: "Les logiciels testés.", cta: "saasradar.fr" },
    ] };
    const f = assembler(etude, sortie, {}, notes);
    expect(f.scenes[0]).toMatchObject({ series: [{ etiquette: "IA", valeur: 85 }, { etiquette: "Productivité" }] });
    expect(notes.join("\n")).toContain("« Intelligence Artificielle » → « IA »");
  });
});
