// Lot 0.6 : journal des clics sous Windows, au format de l'outil Swift du Mac, relu par lireClicsEcran.
import { describe, expect, test } from "bun:test";
import { creerJournalSouris, ligneEcran, ligneSouris } from "../src/zoom/journal-souris";
import { lireClicsEcran } from "../src/zoom/clics-ecran";

describe("journal de la souris (format de outils/clics)", () => {
  test("lignes identiques à celles de l'outil Swift : décimales, booléen, en-tête de l'écran", () => {
    expect(ligneEcran({ largeur: 1512, hauteur: 982 })).toBe('{"ecran":{"largeur":1512,"hauteur":982}}');
    expect(ligneSouris(1.25, 640, 300.5, true)).toBe('{"t":1.250,"x":640.0,"y":300.5,"clic":true}');
    expect(ligneSouris(0, 0, 0, false)).toBe('{"t":0.000,"x":0.0,"y":0.0,"clic":false}');
  });
  test("déplacements limités à 30 par seconde, clics tous gardés", () => {
    let t = 0;
    const j = creerJournalSouris(() => t, { largeur: 1920, hauteur: 1080 });
    for (let i = 0; i < 100; i++) { t = i * 0.01; j.deplacement(i, i); } // 100 mouvements en 1 s
    t = 0.505; j.clic(10, 20);
    t = 0.506; j.clic(11, 21);
    const mouvements = j.lignes.filter((l) => l.includes('"clic":false'));
    expect(mouvements.length).toBeGreaterThanOrEqual(20); // un mouvement tous les 40 ms au plus serrés (événements toutes les 10 ms)
    expect(mouvements.length).toBeLessThanOrEqual(30);
    expect(j.lignes.filter((l) => l.includes('"clic":true')).length).toBe(2);
    expect(j.lignes[0]).toBe('{"ecran":{"largeur":1920,"hauteur":1080}}');
  });
  test("relu par lireClicsEcran : points ramenés aux pixels de la vidéo, clics seuls", () => {
    let t = 0;
    const j = creerJournalSouris(() => t, { largeur: 1280, hauteur: 720 }); // points (écran à 150 % : 1920 × 1080 pixels)
    t = 0.2; j.deplacement(100, 100);
    t = 1.5; j.clic(640, 360);
    t = 3; j.clic(1280, 720);
    const r = lireClicsEcran(j.contenu(), { enregistrement: { largeur: 1440, hauteur: 810 } });
    expect(r).toEqual({ largeur: 1440, hauteur: 810, clics: [{ t: 1.5, x: 720, y: 405 }, { t: 3, x: 1440, y: 810 }] });
  });
});
