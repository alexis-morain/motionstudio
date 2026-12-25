import { describe, expect, test } from "bun:test";
import { annonceFin } from "../ui/src/fin-travail";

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
