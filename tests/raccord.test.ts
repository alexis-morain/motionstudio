import { describe, expect, test } from "bun:test";
import { evaluer, pentesAuxBords, regleParPaire, reperesTransitions, transitionsDuFilm } from "../src/film/raccord";
import { dureeFilmImages, film, TRANSITION_IMAGES } from "../src/film/schema";

// Vitesse (unités par unité de temps) d'un mouvement de `distance` sur `duree`, suivant la courbe b, à l'instant u.
const vitesse = (b: Parameters<typeof evaluer>[0], distance: number, duree: number, u: number) => {
  const h = 1e-4;
  const [a, c] = [Math.max(0, u - h), Math.min(1, u + h)];
  return (distance * (evaluer(b, c) - evaluer(b, a))) / ((c - a) * duree);
};

describe("courbe de Bézier", () => {
  test("part de 0, arrive à 1, monotone", () => {
    const b = [0.5, 0, 0.8, 0.4] as const;
    expect(evaluer(b, 0)).toBeCloseTo(0, 6);
    expect(evaluer(b, 1)).toBeCloseTo(1, 6);
    let avant = 0;
    for (let u = 0.05; u <= 1; u += 0.05) { const y = evaluer(b, u); expect(y).toBeGreaterThanOrEqual(avant); avant = y; }
  });
});

describe("pentes aux bords : la vitesse de fin de A égale celle de début de B", () => {
  test("même distance, même durée", () => {
    const { sortie, entree } = pentesAuxBords({ distance: 1, duree: 1 }, { distance: 1, duree: 1 });
    expect(vitesse(sortie, 1, 1, 1)).toBeCloseTo(vitesse(entree, 1, 1, 0), 1);
    expect(vitesse(sortie, 1, 1, 0)).toBeCloseTo(0, 1); // A part à l'arrêt
    expect(vitesse(entree, 1, 1, 1)).toBeCloseTo(0, 1); // B finit à l'arrêt
  });

  test("distances différentes (zoom : 2,5 en sortie, 1/0,6 en entrée, en logarithme)", () => {
    const dA = Math.log(2.5), dB = Math.log(1 / 0.6);
    const { sortie, entree } = pentesAuxBords({ distance: dA, duree: 5 }, { distance: dB, duree: 5 });
    const vA = vitesse(sortie, dA, 5, 1), vB = vitesse(entree, dB, 5, 0);
    expect(Math.abs(vA - vB) / vA).toBeLessThan(0.05);
  });

  test("les courbes restent des progressions de 0 à 1 sans dépassement", () => {
    const { sortie, entree } = pentesAuxBords({ distance: 3, duree: 1 }, { distance: 0.2, duree: 1 });
    for (let u = 0; u <= 1.0001; u += 0.1) {
      for (const b of [sortie, entree]) { expect(evaluer(b, u)).toBeGreaterThanOrEqual(-1e-6); expect(evaluer(b, u)).toBeLessThanOrEqual(1 + 1e-6); }
    }
  });
});

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const scenes = [
  { type: "accroche", duree: 3, lignes: ["Une accroche"] },
  { type: "site", duree: 5, titre: "Le site", capture: "c.png", defilement: 0.4 },
  { type: "mobile", duree: 4, titre: "Sur mobile", capture: "m.png" },
  { type: "points", duree: 4, points: [{ titre: "Un point", detail: "Son détail" }] },
  { type: "chiffre", duree: 3, valeur: "450", legende: "chantiers" },
  { type: "fin", duree: 4, marque: "M", phrase: "P.", cta: "m.fr" },
];

describe("règle fixe quand le storyboard ne dit rien", () => {
  test("texte → capture : zoom avant ; capture → capture : glissement ; vers la fin : rideau", () => {
    expect(regleParPaire("accroche", "site")).toBe("zoom-avant");
    expect(regleParPaire("site", "mobile")).toBe("glissement");
    expect(regleParPaire("points", "fin")).toBe("rideau");
    expect(regleParPaire("site", "fin")).toBe("rideau");
  });
  test("capture → texte : zoom arrière ; texte → texte : vers le haut", () => {
    expect(regleParPaire("mobile", "points")).toBe("zoom-arriere");
    expect(regleParPaire("points", "chiffre")).toBe("haut");
  });
});

describe("transitions d'un film", () => {
  test("le champ de la scène d'entrée prime, sinon la règle ; rien avant la première scène", () => {
    const f = film.parse({ da, scenes: scenes.map((s, i) => (i === 2 ? { ...s, transition: "droite" } : s)) });
    expect(transitionsDuFilm(f)).toEqual([null, "zoom-avant", "droite", "zoom-arriere", "haut", "rideau"]);
  });

  test("un film sans champ garde sa durée et son nombre d'images", () => {
    const f = film.parse({ da, scenes });
    expect(dureeFilmImages(f)).toBe(scenes.reduce((s, x) => s + x.duree * 30, 0) - 5 * TRANSITION_IMAGES);
    expect(f.scenes.every((s) => s.transition === undefined)).toBe(true);
  });

  test("le schéma refuse une transition inconnue", () => {
    expect(film.safeParse({ da, scenes: [{ ...scenes[0], transition: "explosion" }, scenes[5]] }).success).toBe(false);
  });

  test("un repère de bruitage par transition, à la coupe (milieu de la transition)", () => {
    const f = film.parse({ da, scenes: [scenes[0], scenes[1], scenes[5]] });
    // Scène 2 commence à 90 - 10 = 80 ; scène 3 à 80 + 150 - 10 = 220.
    expect(reperesTransitions(f)).toEqual([
      { image: 80 + TRANSITION_IMAGES / 2, transition: "zoom-avant" },
      { image: 220 + TRANSITION_IMAGES / 2, transition: "rideau" },
    ]);
  });
});
