import { describe, expect, test } from "bun:test";
import { cretes } from "../src/rendu/forme";
import { bornesDuree, coupesDuFilm, placerScenes } from "../src/film/timeline";
import { film } from "../src/film/schema";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 5, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

describe("timeline (lot 3.2)", () => {
  test("scènes placées dans le temps, chevauchements des transitions compris", () => {
    const f = film.parse({ da, scenes: [{ type: "accroche", duree: 3, lignes: ["A"] }, { type: "accroche", duree: 4, lignes: ["B"] }, fin] });
    expect(placerScenes(f)).toEqual([{ debut: 0, fin: 3 }, { debut: 3 - 1 / 3, fin: 7 - 1 / 3 }, { debut: 7 - 2 / 3, fin: 12 - 2 / 3 }]);
    expect(coupesDuFilm(f).map((c) => Number(c.t.toFixed(3)))).toEqual([2.833, 6.5]);
  });

  test("poignée de durée bornée par la voix et par le minimum du gabarit", () => {
    expect(bornesDuree({ type: "accroche", duree: 3 } as never)).toEqual([1.5, 20]);
    expect(bornesDuree({ type: "site", duree: 5, voix: { texte: "x", duree: 4.2 } } as never)).toEqual([4.8, 20]);
  });

  test("forme d'onde : une crête par case, entre 0 et 1", () => {
    const s = new Float32Array(1000).map((_, i) => (i < 500 ? 0.1 : -0.8));
    expect(cretes(s, 4)).toEqual([0.1, 0.1, 0.8, 0.8].map((x) => Number(Math.fround(x).toFixed(3))));
  });
});
