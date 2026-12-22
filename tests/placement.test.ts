// Non-régression de deux corrections faites à l'image (28157b8 et 6179607), sans test jusque-là.
import { describe, expect, test } from "bun:test";
import { cadreDe, gabarit } from "../src/scenes/commun";
import { hautEnregistrement, hauteurEnregistrement, MASQUE_LETTRES } from "../src/scenes/placement";

describe("scène vidéo : l'enregistrement est centré dans la zone de démonstration en vertical", () => {
  test("9:16 : centré verticalement, et non collé sous le titre", () => {
    const c = cadreDe(1080, 1920);
    const d = gabarit(c).demo;
    const h = hauteurEnregistrement(d);
    expect(h).toBeLessThan(d.vitre);
    const haut = hautEnregistrement(c, d);
    expect(haut).toBeGreaterThan(d.top);
    expect(haut - d.top).toBeCloseTo(d.top + d.vitre - (haut + h), -0.5); // autant de place au-dessus qu'en dessous
  });
  test("4:5 et 1:1 : centré aussi, jamais au-dessus de la zone", () => {
    for (const [l, h] of [[1080, 1350], [1080, 1080]]) {
      const c = cadreDe(l, h);
      const d = gabarit(c).demo;
      const haut = hautEnregistrement(c, d);
      expect(haut).toBeGreaterThanOrEqual(d.top);
      expect(haut + hauteurEnregistrement(d)).toBeLessThanOrEqual(d.top + d.vitre);
      // Centré exactement : l'ancien code (28157b8^) posait haut = d.top, faux dès que la vitre dépasse l'enregistrement.
      expect(haut).toBe(d.top + Math.round((d.vitre - hauteurEnregistrement(d)) / 2));
    }
  });
  test("16:9 : position du gabarit paysage inchangée", () => {
    const c = cadreDe(1920, 1080);
    expect(hautEnregistrement(c, gabarit(c).demo)).toBe(170);
  });
});

describe("Lettres : le masque laisse place aux jambages", () => {
  test("au moins 0,25 em sous la ligne (le « g » de Cormorant Garamond descend à 0,28 em)", () => {
    expect(MASQUE_LETTRES.paddingBottom).toBeGreaterThanOrEqual(0.25);
  });
  test("la marge négative rend la place : la mise en page reste celle d'un masque de 0,1 em", () => {
    expect(MASQUE_LETTRES.marginBottom).toBeLessThan(0); // l'ancien masque (6179607^) n'avait ni marge ni place
    expect(MASQUE_LETTRES.paddingBottom + MASQUE_LETTRES.marginBottom).toBeCloseTo(0.1, 9);
  });
});

// Premier usage, défaut 8 : en 4:5 et 9:16, la scène « etapes » laissait le tiers bas vide.
describe("étapes en format empilé : la colonne occupe la hauteur disponible", () => {
  test("9:16 et 4:5 : centrée dans sa zone, le bas n'est plus vide ; au-dessus des sous-titres", async () => {
    const { colonneEtapes } = await import("../src/scenes/placement");
    for (const [l, h] of [[1080, 1920], [1080, 1350]]) {
      for (const n of [2, 3, 4, 5]) {
        const c = cadreDe(l, h);
        const k = colonneEtapes(c, n, true);
        const bas = k.haut + (n - 1) * k.pas + k.rond + 50;
        expect(bas).toBeGreaterThan(h * 0.6);
        expect(bas).toBeLessThanOrEqual(k.zoneBas + 1);
        expect(Math.abs((k.haut - k.zoneHaut) - (k.zoneBas - bas))).toBeLessThan(2);
        // Avec sous-titres, la colonne reste au-dessus de leur pastille (jusqu'à 3 étapes : au-delà, la place manque).
        if (n > 3) continue;
        const cs = cadreDe(l, h, Math.round(h * 0.65));
        const ks = colonneEtapes(cs, n, true);
        expect(ks.haut + (n - 1) * ks.pas + ks.rond + 50).toBeLessThanOrEqual(cs.basLibre);
      }
    }
  });
  test("9:16 : la colonne reste hors des 18 % du bas (interface des réseaux)", async () => {
    const { colonneEtapes } = await import("../src/scenes/placement");
    const k = colonneEtapes(cadreDe(1080, 1920), 3, true);
    expect(k.zoneBas).toBeLessThanOrEqual(1920 * 0.82);
  });
});

// Premier usage, défaut 10 : la pastille des sous-titres cachait le bas de la capture de la scène « site ».
describe("sous-titres : les démonstrations restent au-dessus de la pastille", () => {
  test("navigateur et téléphone s'arrêtent au-dessus de basLibre ; sans sous-titres, rien ne change", () => {
    for (const [l, h] of [[1920, 1080], [1080, 1350], [1080, 1080], [1080, 1920]]) {
      const sans = gabarit(cadreDe(l, h));
      expect(gabarit(cadreDe(l, h, h))).toEqual(sans);
      const basLibre = Math.round(h * 0.75);
      const g = gabarit(cadreDe(l, h, basLibre));
      expect(g.demo.top + 46 + g.demo.vitre).toBeLessThanOrEqual(basLibre);
      expect(g.tel.top + g.tel.width * 2.05).toBeLessThanOrEqual(basLibre);
      // Le téléphone rétréci reste centré sur la même verticale.
      expect(g.tel.left + g.tel.width / 2).toBeCloseTo(sans.tel.left + sans.tel.width / 2, 0);
    }
  });
});

describe("zone sûre des scènes libres (useZone)", () => {
  test("sans sous-titres, en 16:9 : toute la hauteur entre les marges", async () => {
    const { zoneSure } = await import("../src/scenes/placement");
    expect(zoneSure(cadreDe(1920, 1080))).toMatchObject({ left: 160, top: 90, largeur: 1600, hauteur: 900, bas: 990 });
  });
  test("avec sous-titres : le bas de la zone reste au-dessus de la pastille", async () => {
    const { zoneSure } = await import("../src/scenes/placement");
    const z = zoneSure(cadreDe(1920, 1080, 880));
    expect(z.bas).toBeLessThanOrEqual(860);
    expect(z.top + z.hauteur).toBe(z.bas);
  });
  test("en 9:16, hors des 18 % du bas (interface des réseaux)", async () => {
    const { zoneSure } = await import("../src/scenes/placement");
    expect(zoneSure(cadreDe(1080, 1920)).bas).toBeLessThanOrEqual(Math.floor(1920 * 0.82));
  });
});
