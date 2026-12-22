// Réglage « qualité maximale » (décision d'Alexis du 8/12) : HTML-in-canvas seulement si le navigateur l'a (Chrome),
// désactivé ailleurs avec une explication ; jamais par défaut.
import { describe, expect, test } from "bun:test";
import { etatQualiteMaximale } from "../src/web/html-in-canvas";

describe("qualité maximale", () => {
  test("navigateur avec la capture HTML-in-canvas : proposée, décochée par défaut", () => {
    const e = etatQualiteMaximale({ web: true, prototype: { requestPaint() {} } });
    expect(e).toEqual({ disponible: true, parDefaut: false, explication: expect.stringContaining("2 à 3 fois plus lent") });
  });
  test("navigateur sans (Safari, Firefox) : désactivée, avec la raison", () => {
    const e = etatQualiteMaximale({ web: true, prototype: {} });
    expect(e.disponible).toBe(false);
    expect(e.explication).toMatch(/Chrome seulement/);
  });
  test("studio local : toujours proposée (le rendu se fait dans le Chrome du moteur, pas dans le navigateur du studio)", () => {
    expect(etatQualiteMaximale({ web: false, prototype: {} }).disponible).toBe(true);
  });
});
