// Lot W5 : images datées de la visite par le service (format du paquet) et choix des images d'une vidéo à 30 i/s. Pur.
import { describe, expect, test } from "bun:test";
import { imagesConstantes, lirePaquetImages, paquetImages, partiesPaquet } from "../src/etude/visite-commune";

describe("paquet des images de la visite", () => {
  test("aller-retour : dimensions, dates et JPEG intacts ; parties = paquet", () => {
    const images = [{ t: 0, jpeg: new Uint8Array([255, 216, 1]) }, { t: 0.033, jpeg: new Uint8Array([255, 216, 2, 3]) }, { t: 1.5, jpeg: new Uint8Array(0) }];
    const p = paquetImages(1440, 900, images);
    const l = lirePaquetImages(p);
    expect([l.largeur, l.hauteur]).toEqual([1440, 900]);
    expect(l.images.map((i) => [i.t, [...i.jpeg]])).toEqual(images.map((i) => [i.t, [...i.jpeg]]));
    const joint = new Uint8Array(partiesPaquet(1440, 900, images).flatMap((x) => [...x]));
    expect([...joint]).toEqual([...p]);
  });
  test("fichier étranger ou tronqué refusé", () => {
    expect(() => lirePaquetImages(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toThrow("illisibles");
    const p = paquetImages(10, 10, [{ t: 0, jpeg: new Uint8Array(50) }]);
    expect(() => lirePaquetImages(p.subarray(0, p.length - 5))).toThrow("tronquées");
  });
});

describe("images d'une vidéo à débit constant", () => {
  test("la dernière image arrivée tient l'écran jusqu'à la suivante", () => {
    expect(imagesConstantes([0, 0.05, 0.2], 0.3, 10)).toEqual([0, 1, 2]);
    expect(imagesConstantes([0, 0.15, 0.32], 0.4, 10)).toEqual([0, 0, 1, 1]);
    expect(imagesConstantes([0], 0.1, 30)).toEqual([0, 0, 0]);
    expect(imagesConstantes([0, 1], 2, 1)).toEqual([0, 1]);
  });
});
