import { describe, expect, test } from "bun:test";
import { cibleDuree, lireDuree, scenesConseillees } from "../src/modeles";
import { film } from "../src/film/schema";

describe("durée du film (lot 2.2)", () => {
  test("Auto : les bornes du modèle ; durée choisie : une fourchette serrée autour", () => {
    expect(cibleDuree("lancement")).toEqual([20, 30]);
    expect(cibleDuree("lancement", "auto")).toEqual([20, 30]);
    expect(cibleDuree("lancement", 60)).toEqual([54, 66]);
    expect(cibleDuree("inconnu", 15)).toEqual([14, 17]);
  });

  test("lecture : de 15 s à 2 min, ou Auto", () => {
    expect(lireDuree(undefined)).toBe("auto");
    expect(lireDuree("auto")).toBe("auto");
    expect(lireDuree("45")).toBe(45);
    expect(() => lireDuree(10)).toThrow(/15 s à 2 min/);
    expect(() => lireDuree(150)).toThrow(/15 s à 2 min/);
  });

  test("nombre de scènes conseillé selon la durée", () => {
    expect(scenesConseillees([12, 18])).toEqual([3, 6]);
    expect(scenesConseillees([108, 132])).toEqual([21, 24]);
  });

  test("un film de 2 min tient dans le schéma (plus de 10 scènes)", () => {
    const fin = { type: "fin", duree: 4, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };
    const accroche = { type: "accroche", duree: 4, lignes: ["Une ligne courte."] };
    const f = film.parse({ da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, scenes: [...Array(23).fill(accroche), fin] });
    expect(f.scenes).toHaveLength(24);
  });
});

describe("storyboard : durée choisie", () => {
  test("le prompt annonce la durée et le nombre de scènes ; un film trop court est renvoyé", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const dossier = mkdtempSync(join(tmpdir(), "ms-duree-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" };
    const court = JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Une ligne courte."] }, fin] });
    const long = JSON.stringify({ scenes: [...Array(9).fill({ type: "accroche", duree: 4, lignes: ["Une ligne de six mots ici."] }), fin] });
    const prompts: string[] = [];
    await genererStoryboard(dossier, "", (p) => { prompts.push(p); return prompts.length === 1 ? court : long; }, { reglages: {}, duree: 40 }, async () => []);
    expect(prompts[0]).toContain("36 à 44 secondes");
    expect(prompts[1]).toContain("ajoute des scènes");
  });
});

describe("storyboard avec voix off : durée estimée avant la synthèse", () => {
  test("une voix se lit à environ 2,8 mots par seconde (voix du Mac mesurées)", async () => {
    const { dureeVoixEstimee } = await import("../src/storyboard/controles");
    expect(dureeVoixEstimee("Vous décrivez le besoin, on chiffre sans frais sous quarante-huit heures, puis l’atelier se met au travail.")).toBeCloseTo(6.1, 0);
    expect(dureeVoixEstimee("Atelier Ferrand, ébéniste à Tours.")).toBeCloseTo(1.8, 0);
  });

  test("des voix trop longues pour la durée choisie sont renvoyées, avec un budget de mots", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const dossier = mkdtempSync(join(tmpdir(), "ms-duree-voix-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const voix = (n: number) => ({ texte: Array(n).fill("mot").join(" ") + "." });
    const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr", voix: voix(6) };
    const accroche = (n: number) => ({ type: "accroche", duree: 3, lignes: ["Une ligne courte."], voix: voix(n) });
    const bavard = JSON.stringify({ scenes: [accroche(20), { ...accroche(20), lignes: ["Une autre ligne."] }, accroche(20), fin] });
    const juste = JSON.stringify({ scenes: [accroche(10), { ...accroche(10), lignes: ["Une autre ligne."] }, accroche(8), fin] });
    const prompts: string[] = [];
    await genererStoryboard(dossier, "", (p) => { prompts.push(p); return prompts.length === 1 ? bavard : juste; }, { reglages: {}, duree: 20, voix: true }, async () => []);
    expect(prompts[0]).toMatch(/\d+ mots de voix off en tout/);
    expect(prompts[1]).toContain("voix trop longues");
    expect(prompts).toHaveLength(2);
  });
});

test("après la synthèse des voix, la durée réelle est comparée à la fourchette (le contrôle du storyboard n'est qu'une estimation)", async () => {
  const { ecartDuree } = await import("../src/modeles");
  expect(ecartDuree(24.3, [18, 22])).toContain("24,3 s");
  expect(ecartDuree(24.3, [18, 22])).toContain("18 à 22 s");
  expect(ecartDuree(24.2, [18, 22])).toBeNull();
  expect(ecartDuree(14, [18, 22])).toContain("court");
  expect(ecartDuree(20, [18, 22])).toBeNull();
});
