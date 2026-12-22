import { describe, expect, test } from "bun:test";
import { controlerRendu } from "../src/controle";

const attendu = { images: 180, largeur: 1920, hauteur: 1080 };
const bon = { images: 180, largeur: 1920, hauteur: 1080, octets: 2_000_000 };

describe("contrôle d'un rendu", () => {
  test("un rendu conforme ne signale rien", () => {
    expect(controlerRendu(bon, attendu)).toEqual([]);
  });

  test("signale un nombre d'images différent", () => {
    expect(controlerRendu({ ...bon, images: 150 }, attendu)).toEqual(["150 images au lieu de 180"]);
  });

  test("signale une mauvaise taille", () => {
    expect(controlerRendu({ ...bon, largeur: 1280, hauteur: 720 }, attendu)).toEqual([
      "1280x720 au lieu de 1920x1080",
    ]);
  });

  test("signale un fichier presque vide, signe d'un rendu raté", () => {
    expect(controlerRendu({ ...bon, octets: 2_000 }, attendu)).toEqual(["fichier de 2000 octets, rendu suspect"]);
  });

  test("signale un fichier illisible", () => {
    expect(controlerRendu(null, attendu)).toEqual(["fichier absent ou illisible"]);
  });

  test("signale un conteneur plus long que la vidéo (lot 5.2)", () => {
    expect(controlerRendu({ ...bon, dureeConteneur: 6.4, dureeVideo: 6 }, attendu)).toEqual(["conteneur de 6.40 s pour une vidéo de 6.00 s"]);
    expect(controlerRendu({ ...bon, dureeConteneur: 6.02, dureeVideo: 6 }, attendu)).toEqual([]);
  });
});
