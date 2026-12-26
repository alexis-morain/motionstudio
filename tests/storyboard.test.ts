import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { assembler, extraireJson, storyboardMarkdown } from "../src/storyboard/generer";

describe("lecture de la réponse du LLM", () => {
  test("extrait un objet JSON entouré de texte ou d'une clôture de code", () => {
    expect(extraireJson('Voici :\n```json\n{"scenes": [1, 2]}\n```\nVoilà.')).toEqual({ scenes: [1, 2] });
    expect(extraireJson('{"a": {"b": "}"}}')).toEqual({ a: { b: "}" } });
  });

  test("échoue clairement sans JSON", () => {
    expect(() => extraireJson("aucun objet ici")).toThrow(/JSON/);
  });
});

const etude = {
  palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" },
  police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] },
  logo: "logo.png",
  captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
};

describe("assemblage du film", () => {
  test("pose la DA de l'étude et force les chemins de captures", () => {
    const f = assembler(etude, {
      scenes: [
        { type: "site", duree: 5, titre: "Un titre", capture: "n'importe.png", defilement: 0.4 },
        { type: "mobile", duree: 4, titre: "Sur mobile", capture: "x" },
        { type: "fin", duree: 4, marque: "M", phrase: "P", cta: "Allez sur m.fr" },
      ],
    });
    expect(f.da).toEqual({ ...etude.palette, police: etude.police, logo: "logo.png", logoFond: null });
    expect(f.scenes[0]).toMatchObject({ capture: "captures/desktop.png" });
    expect(f.scenes[1]).toMatchObject({ capture: "captures/mobile.png" });
  });
});

describe("nom de la marque", () => {
  test("le mot « Marque » recopié du schéma laisse la place au vrai nom, celui de la dernière scène", () => {
    const notes: string[] = [];
    const f = assembler(etude, { scenes: [{ type: "ouverture", duree: 2, nom: "Marque" }, { type: "fin", duree: 4, marque: "MotionStudio", phrase: "P", cta: "m.fr" }] }, {}, notes);
    expect(f.scenes[0]).toMatchObject({ nom: "MotionStudio" });
    expect(notes.join()).toContain("MotionStudio");
    const g = assembler(etude, { scenes: [{ type: "ouverture", duree: 2, nom: "Atelier" }, { type: "fin", duree: 4, marque: "Atelier Bois", phrase: "P", cta: "m.fr" }] });
    expect(g.scenes[0]).toMatchObject({ nom: "Atelier" });
  });
});

describe("assemblage : charte enrichie", () => {
  test("la charte de l'étude passe dans la DA du film", () => {
    const charteEtude = { surface: "#ffffff", bordure: "#e4ddd0", rayon: { bouton: 6, carte: 16 }, ombre: "douce" as const, palette: ["#ff5a1f", "#111111"] };
    const f = assembler({ ...etude, charte: charteEtude }, { scenes: [{ type: "fin", duree: 4, marque: "M", phrase: "P", cta: "m.fr" }] });
    expect(f.da).toMatchObject(charteEtude);
  });
});

describe("STORYBOARD.md", () => {
  test("liste les scènes avec leurs temps et leurs textes", () => {
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
      scenes: [
        { type: "accroche", duree: 3, lignes: ["Trouver le bon outil prend des semaines."] },
        { type: "fin", duree: 4, marque: "SaaS Radar", phrase: "Comparez avant de payer.", cta: "saasradar.fr" },
      ],
    });
    const md = storyboardMarkdown(f, ["scène 2 (fin) : 4 s portée à 5 s pour la lecture"]);
    expect(md).toContain("| 1 | 0,0 s | accroche | Trouver le bon outil prend des semaines. |");
    expect(md).toContain("| 2 | 2,7 s | fin | SaaS Radar / Comparez avant de payer. / saasradar.fr |");
    expect(md).toContain("Durée totale : 6,7 s");
    expect(md).toContain("portée à 5 s");
  });
});
