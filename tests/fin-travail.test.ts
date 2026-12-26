import { describe, expect, test } from "bun:test";
import { annonceFin, reecritLeFilm } from "../ui/src/fin-travail";

const fin = "2026-12-25T10:00:00.000Z";

describe("annonce de fin de travail dans l'éditeur", () => {
  test("rien tant que le travail court, ni sans travail suivi", () => {
    expect(annonceFin("rendu", { travail: { type: "rendu" }, dernierTravail: null, journal: [] })).toBeNull();
    expect(annonceFin(null, { travail: null, dernierTravail: { type: "rendu", ok: true, fin }, journal: [] })).toBeNull();
  });
  test("rendu réussi : film prêt", () => {
    expect(annonceFin("rendu", { travail: null, dernierTravail: { type: "rendu", ok: true, fin }, journal: ["film : 18 s"] }))
      .toEqual({ ton: "ok", type: "rendu", film: true });
  });
  test("autre travail réussi : fini, sans film", () => {
    expect(annonceFin("modification", { travail: null, dernierTravail: { type: "modification", ok: true, fin }, journal: [] }))
      .toEqual({ ton: "ok", type: "modification", film: false });
  });
  test("échec : la dernière ligne non vide du journal est la raison", () => {
    expect(annonceFin("rendu", { travail: null, dernierTravail: { type: "rendu", ok: false, fin }, journal: ["étape 1", "  Error: disque plein  ", ""] }))
      .toEqual({ ton: "erreur", type: "rendu", raison: "Error: disque plein" });
  });
  test("moteur qui ne dit pas la fin (studio web, ancienne version) : fini sans se prononcer sur le film", () => {
    expect(annonceFin("voix", { travail: null, journal: [] })).toEqual({ ton: "ok", type: "voix", film: false });
  });
  test("le dernier travail fini n'est pas celui qu'on suivait : on ne lui prête pas son résultat", () => {
    expect(annonceFin("voix", { travail: null, dernierTravail: { type: "rendu", ok: false, fin }, journal: ["x"] }))
      .toEqual({ ton: "ok", type: "voix", film: false });
  });
});

// Une retouche faite pendant ces travaux serait perdue ou refusée : l'éditeur fige ses champs.
describe("travaux qui réécrivent le storyboard", () => {
  test("rendu, voix, demande, scène libre, face caméra et réécriture : figés", () => {
    for (const t of ["rendu", "voix off", "modification", "scène libre", "face caméra", "storyboard", "préparation"]) expect(reecritLeFilm(t)).toBe(true);
  });
  test("contrôle, doublage, génération, visite, écran, référence : l'édition continue", () => {
    for (const t of ["contrôle", "doublage", "génération", "visite du site", "enregistrement de l'écran", "référence", "bibliothèque", null, undefined]) expect(reecritLeFilm(t)).toBe(false);
  });
});
