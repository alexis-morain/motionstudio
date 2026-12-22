// Étiquettes des scènes site et mobile en format empilé (test-exemple-2p, scène « site » : « Modifiable par vous »
// cachait « passe » sur la capture). Elles se posent hors de la capture, dans une bande sous la démonstration, que le
// gabarit réserve en raccourcissant le navigateur ou le téléphone.
import { describe, expect, test } from "bun:test";
import { cadreDe, gabarit } from "../src/scenes/commun";
import { parametresSousTitres } from "../src/film/sous-titres-texte";
import { ETIQUETTE, ETIQUETTE_COMPACTE, hauteurBande, largeurEtiquette, poseEtiquettes, rangeesEtiquettes } from "../src/scenes/placement";

const DEUXP = ["Sans abonnement", "Modifiable par vous", "2 semaines"];
const LONGUES = ["Peinture, plâtrerie, isolation", "Rénovation à Aigle", "Toutes les catégories"];
// Bas libre avec sous-titres, calculé comme Film.tsx.
const sousTitres = (l: number, h: number) => {
  const st = parametresSousTitres(cadreDe(l, h).forme, h);
  return cadreDe(l, h, Math.round(h - st.bas - st.taille * 3.1 - 20));
};
// Formats empilés, sans et avec sous-titres.
const CADRES = [cadreDe(1080, 1920), cadreDe(1080, 1350), cadreDe(1080, 1080), sousTitres(1080, 1920), sousTitres(1080, 1350), sousTitres(1080, 1080)];

describe("rangées d'étiquettes", () => {
  test("chaque rangée tient dans la largeur, aucune étiquette perdue", () => {
    for (const textes of [DEUXP, LONGUES]) {
      const r = rangeesEtiquettes(textes, 900);
      expect(r.flat()).toEqual(textes);
      for (const rangee of r) {
        const l = rangee.reduce((s, t) => s + largeurEtiquette(t), 0) + (rangee.length - 1) * ETIQUETTE.ecart;
        expect(l).toBeLessThanOrEqual(900);
      }
    }
  });
  test("largeur prudente : 32 px gras, au moins 0,6 em par caractère", () => {
    expect(largeurEtiquette("Modifiable par vous")).toBeGreaterThanOrEqual(19 * 32 * 0.6 + 70);
  });
});

describe("pose des étiquettes hors de la capture", () => {
  test("site : la bande commence sous le navigateur et finit au-dessus du bas libre", () => {
    for (const c of CADRES) {
      for (const textes of [DEUXP, LONGUES, ["Une seule"]]) {
        const p = poseEtiquettes(c, gabarit(c), textes, "site");
        const d = p.gabarit.demo;
        expect(p.haut).toBeGreaterThanOrEqual(d.top + 46 + d.vitre + 16);
        expect(p.haut + p.bande).toBeLessThanOrEqual(Math.min(c.basLibre, c.hauteur) - 20);
        expect(d.vitre).toBeGreaterThanOrEqual(120);
        expect(p.gabarit.tel).toEqual(gabarit(c).tel);
      }
    }
  });
  test("site en maquettes 3D : la bande commence sous le portable, réduit s'il le faut", () => {
    for (const c of CADRES) {
      const g = gabarit(c);
      const p = poseEtiquettes(c, g, DEUXP, "site", true);
      expect(p.portable).toBeLessThanOrEqual(g.demo.width * 0.8);
      expect(p.haut).toBeGreaterThanOrEqual(g.demo.top + 30 + p.portable * 0.653 + 16);
      expect(p.haut + p.bande).toBeLessThanOrEqual(Math.min(c.basLibre, c.hauteur) - 20);
    }
    const v = cadreDe(1080, 1920);
    expect(poseEtiquettes(v, gabarit(v), DEUXP, "site", true).portable).toBe(gabarit(v).demo.width * 0.8);
  });
  test("mobile : la bande commence sous le téléphone, qui garde son axe", () => {
    for (const c of CADRES) {
      const g = gabarit(c);
      const p = poseEtiquettes(c, g, LONGUES.slice(0, 2), "mobile");
      const t = p.gabarit.tel;
      expect(p.haut).toBeGreaterThanOrEqual(t.top + t.width * 2.05 + 16);
      expect(t.width).toBeGreaterThanOrEqual(120);
      expect(p.haut + p.bande).toBeLessThanOrEqual(Math.min(c.basLibre, c.hauteur) - 20);
      expect(t.left + t.width / 2).toBeCloseTo(g.tel.left + g.tel.width / 2, 5);
    }
  });
  test("hauteur de bande : une rangée par ligne d'étiquettes", () => {
    const c = cadreDe(1080, 1920);
    const p = poseEtiquettes(c, gabarit(c), DEUXP, "site");
    const n = rangeesEtiquettes(DEUXP, c.utile).length;
    expect(p.taille).toBe(ETIQUETTE);
    expect(p.bande).toBe(n * ETIQUETTE.hauteur + (n - 1) * ETIQUETTE.ecart);
  });
  test("1:1 sous-titré : la taille normale laisserait trop peu de capture, taille compacte", () => {
    const c = sousTitres(1080, 1080);
    const p = poseEtiquettes(c, gabarit(c), ["Analyses indépendantes", "Méthodologie publique", "Sponsoring signalé"], "site");
    expect(p.taille).toBe(ETIQUETTE_COMPACTE);
    expect(p.bande).toBe(hauteurBande(["Analyses indépendantes", "Méthodologie publique", "Sponsoring signalé"], c.utile, ETIQUETTE_COMPACTE));
  });
  test("sans étiquette, ou en 16:9 (étiquettes dans la colonne du titre) : gabarit inchangé", () => {
    const v = cadreDe(1080, 1920);
    expect(poseEtiquettes(v, gabarit(v), [], "site").gabarit).toEqual(gabarit(v));
    const p = cadreDe(1920, 1080);
    expect(poseEtiquettes(p, gabarit(p), DEUXP, "site").gabarit).toEqual(gabarit(p));
    expect(poseEtiquettes(p, gabarit(p), DEUXP, "mobile").gabarit).toEqual(gabarit(p));
  });
});
