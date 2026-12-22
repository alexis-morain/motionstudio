// Premier usage, défaut 2 : « Maquette pour 2p Rénovations » posé sur la capture de la landing d'Alexis.
// Un nom propre écrit sur une capture doit venir du site capturé.
import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { nomsHorsCapture } from "../src/storyboard/controles";
import { promptStoryboard } from "../src/prompts/storyboard";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const SITE = "Création de site internet, rapide et souverain. Alexis Morain conçoit des sites pour les artisans du bâtiment. WordPress coûte cher. Contact : alexis.morain.fr";
const fin = { type: "fin", duree: 4, marque: "Alexis Morain", phrase: "Un site à vous.", cta: "alexis.morain.fr" };

describe("noms posés sur une capture", () => {
  test("refuse un nom d'entreprise absent du site capturé (titre de appareils, site, mobile)", () => {
    const f = film.parse({ da: DA, scenes: [
      { type: "appareils", duree: 5, titre: "Maquette pour 2p Rénovations, à Aigle", desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
      { type: "site", duree: 5, titre: "Le site de Dupont Toitures", capture: "captures/desktop.png", defilement: 0.4, etiquettes: ["Rapide", "Chez Martin"] },
      fin,
    ] });
    const noms = nomsHorsCapture(f, SITE).map((x) => x.nom);
    expect(noms).toContain("2p Rénovations");
    expect(noms).toContain("Aigle");
    expect(noms).toContain("Dupont Toitures");
    expect(noms).toContain("Chez Martin");
  });

  test("accepte les noms du site capturé, le premier mot d'un texte et les scènes sans capture", () => {
    const f = film.parse({ da: DA, scenes: [
      { type: "accroche", duree: 3, lignes: ["2p Rénovations attend son site."] },
      { type: "site", duree: 5, titre: "Alexis Morain, sites rapides", capture: "captures/desktop.png", defilement: 0.4, etiquettes: ["Plus léger que WordPress", "Rapide. Souverain"] },
      { type: "mobile", duree: 4, titre: "Lisible sur téléphone", capture: "captures/mobile.png" },
      fin,
    ] });
    expect(nomsHorsCapture(f, SITE)).toEqual([]);
  });

  test("une capture qui n'est pas celle du site (image posée à la main) n'est pas contrôlée", () => {
    const f = film.parse({ da: DA, scenes: [
      { type: "site", duree: 5, titre: "Maquette pour 2p Rénovations", capture: "images/2p-desktop.png", defilement: 0.4 },
      fin,
    ] });
    expect(nomsHorsCapture(f, SITE)).toEqual([]);
  });

  test("le prompt du storyboard l'interdit en clair", () => {
    const p = promptStoryboard({ etude: { titre: "T", description: "", h1: "", h2: [], boutons: [], paragraphes: [], langue: "fr", url: "https://x.fr", captures: { desktop: "a", mobile: "b" } }, brief: "", options: {} });
    expect(p).toMatch(/capture[^.\n]*ne nomme jamais[^\n]*autre site/i);
  });
});
