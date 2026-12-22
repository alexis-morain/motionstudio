import { describe, expect, test } from "bun:test";
import { dimensions, film } from "../src/film/schema";
import { ajusterDurees, textesDeScene } from "../src/storyboard/controles";
import { MODELES } from "../src/modeles";
import { lireVoixMac, commandeSay } from "../src/voix/voix";
import { volumeMusique } from "../src/film/musique";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 6, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

describe("formats", () => {
  test("1:1 et 9:16 en plus de 16:9 et 4:5", () => {
    expect(dimensions("1:1")).toEqual({ largeur: 1080, hauteur: 1080 });
    expect(dimensions("9:16")).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(film.parse({ da, scenes: [fin], format: "9:16" }).format).toBe("9:16");
  });
});

describe("maquettes 3D et nouvelles scènes", () => {
  test("le film choisit des maquettes à plat ou en 3D, à plat par défaut", () => {
    expect(film.parse({ da, scenes: [fin] }).maquettes).toBe("plat");
    expect(film.parse({ da, scenes: [fin], maquettes: "3d" }).maquettes).toBe("3d");
  });

  test("scène appareils : ordinateur et téléphone ensemble", () => {
    const f = film.parse({ da, scenes: [{ type: "appareils", duree: 5, titre: "Partout", desktop: "captures/desktop.png", mobile: "captures/mobile.png" }, fin] });
    expect(textesDeScene(f.scenes[0])).toEqual(["Partout"]);
  });

  test("scène image : une photo du projet, avec titre et légende facultative", () => {
    const f = film.parse({ da, scenes: [{ type: "image", duree: 4, image: "images/chantier.jpg", titre: "Escalier en chêne" }, fin] });
    expect(f.scenes[0]).toMatchObject({ legende: "" });
  });
});

describe("voix off", () => {
  test("une scène porte un texte de voix, avec la durée du fichier une fois synthétisé", () => {
    const f = film.parse({
      da, voixOff: { moteur: "mac", voix: "Thomas" },
      scenes: [{ type: "accroche", duree: 2, lignes: ["Un site, un film."], voix: { texte: "Un site en entrée, un film en sortie, en deux minutes.", fichier: "voix/scene-1.wav", duree: 4.2 } }, fin],
    });
    expect(f.voixOff?.voix).toBe("Thomas");
    // la scène dure au moins le temps de sa voix, plus une respiration
    expect(ajusterDurees(f).film.scenes[0].duree).toBeGreaterThanOrEqual(4.2 + 0.4);
  });

  test("la musique baisse pendant la voix", () => {
    const voix = [{ debut: 30, fin: 90 }];
    expect(volumeMusique(60, 300, 30, voix)).toBeCloseTo(0.3, 2);
    expect(volumeMusique(150, 300, 30, voix)).toBe(1);
  });

  test("liste des voix du Mac par langue", () => {
    const sortie = `Thomas (Français (France)) fr_FR    # Bonjour, je m’appelle Thomas.
Flo (Français (France)) fr_FR    # Bonjour, je m’appelle Flo.
Samantha            en_US    # Hello, my name is Samantha.
Amélie (Français (Canada)) fr_CA    # Bonjour! Je m’appelle Amélie.`;
    expect(lireVoixMac(sortie)).toEqual([
      { nom: "Thomas", langue: "fr_FR" }, { nom: "Flo", langue: "fr_FR" },
      { nom: "Samantha", langue: "en_US" }, { nom: "Amélie", langue: "fr_CA" },
    ]);
  });

  test("commande say : voix, débit et sortie AIFF", () => {
    expect(commandeSay("Bonjour.", "Thomas", "/t/a.aiff")).toEqual(["say", "-v", "Thomas", "-r", "175", "-o", "/t/a.aiff", "Bonjour."]);
  });
});

describe("modèles de films", () => {
  test("six modèles, chacun avec durée cible, format conseillé et consigne", () => {
    expect(Object.keys(MODELES)).toEqual(["lancement", "explainer", "entreprise", "social", "temoignage", "annonce"]);
    for (const m of Object.values(MODELES)) {
      expect(m.duree[0]).toBeLessThan(m.duree[1]);
      expect(["16:9", "4:5", "1:1", "9:16"]).toContain(m.format);
      expect(m.consigne.length).toBeGreaterThan(40);
    }
  });
});
