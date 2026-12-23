import { expect, test } from "bun:test";
import { controlesDuMarkdown, expliquerDuree } from "../src/film/ecart-duree";

const sc = (duree: number, voix?: number) => ({ type: "ouverture", duree, ...(voix ? { voix: { texte: "x", duree: voix } } : {}) });
const film = (...scenes: unknown[]) => ({ scenes }) as never;

test("rien à dire dans les 5 % de la durée demandée", () => {
  expect(expliquerDuree(23, 22, film(sc(5)), [])).toBeNull();
});

test("scènes allongées pour la lecture, avec le gain", () => {
  const m = expliquerDuree(24.9, 22, film(sc(5.5), sc(4)), ["scène 1 (accroche) : 4 s portée à 5.5 s pour la lecture"])!;
  expect(m).toContain("24,9 s pour 22 s demandées (+13 %)");
  expect(m).toContain("1 scène allongée pour la lecture (+1,5 s)");
});

test("scène allongée pour suivre une voix plus longue, l'autre pour la lecture", () => {
  const m = expliquerDuree(26, 22, film(sc(5.6, 5), sc(5, 3)), [
    "scène 1 (points) : 4 s portée à 5.6 s pour la lecture",
    "scène 2 (fin) : 3.5 s portée à 5 s pour la lecture",
  ])!;
  expect(m).toContain("1 scène allongée pour suivre sa voix (+1,6 s)");
  expect(m).toContain("1 scène allongée pour la lecture (+1,5 s)");
});

test("aucune scène portée : la somme des scènes dépasse déjà la durée demandée", () => {
  const m = expliquerDuree(26, 22, film(sc(14), sc(14)), [])!;
  expect(m).toContain("les scènes du storyboard font 28 s, moins les raccords");
});

test("lit les contrôles d'un STORYBOARD.md", () => {
  const md = "# x\n\n## Contrôles\n\n- scène 1 (accroche) : 3 s portée à 3.2 s pour la lecture\n- autre note\n\nPour corriger : …\n";
  expect(controlesDuMarkdown(md)).toEqual(["scène 1 (accroche) : 3 s portée à 3.2 s pour la lecture", "autre note"]);
  expect(controlesDuMarkdown("# sans contrôles")).toEqual([]);
});
