// Clic sur un élément de l'aperçu (lot B3) : quel champ de quelle scène est sous le pointeur.
import { describe, expect, test } from "bun:test";
import type { Scene } from "../src/film/schema";
import { demandeGlobale } from "../src/storyboard/demande";
import { amorce, champVise, scenesAImage } from "../ui/src/clic-apercu";

const site = { type: "site", duree: 5, titre: "Ce que nous faisons", capture: "captures/desktop.png", defilement: 0.5, etiquettes: ["Peinture", "Sol"] } as Scene;
const points = { type: "points", duree: 5, points: [{ titre: "Un avis ?", detail: "Rendu en 2 jours" }, { titre: "Sol", detail: "" }] } as Scene;

describe("champ visé", () => {
  test("le bloc entier est reconnu même quand chaque mot est animé à part", () => {
    expect(champVise(site, { textes: ["nous ", "Ce que nous faisons", "Ce que nous faisonsPeintureSol"], images: [] })).toEqual({ chemin: "titre", valeur: "Ce que nous faisons", rang: 1 });
  });
  test("une étiquette, un point : le chemin porte son rang", () => {
    expect(champVise(site, { textes: ["Sol"], images: [] })?.chemin).toBe("etiquettes.1");
    expect(champVise(points, { textes: ["Sol"], images: [] })?.chemin).toBe("points.1.titre");
  });
  test("les espaces insécables posées à l'affichage ne gênent pas", () => {
    expect(champVise(points, { textes: ["Un avis\u202f?"], images: [] })?.chemin).toBe("points.0.titre");
  });
  test("une image est reconnue à son fichier, après les textes", () => {
    expect(champVise(site, { textes: [], images: ["http://localhost:4317/media/x/captures/desktop.png"] })).toEqual({ chemin: "capture", valeur: "captures/desktop.png", rang: -1 });
    expect(champVise(site, { textes: ["Sol"], images: ["/media/x/captures/desktop.png"] })?.chemin).toBe("etiquettes.1");
  });
  test("un chiffre en cours de comptage reste la valeur", () => {
    const s = { type: "chiffre", duree: 3, valeur: "1200", legende: "outils" } as Scene;
    expect(champVise(s, { textes: ["1\u202f200"], images: [] })?.chemin).toBe("valeur");
    expect(champVise(s, { textes: ["847"], images: [] })?.chemin).toBe("valeur");
  });
  test("un sous-titre renvoie à la voix off", () => {
    const s = { ...site, voix: { texte: "Peinture, plâtrerie et isolation." } } as Scene;
    expect(champVise(s, { textes: ["plâtrerie ", "plâtrerie et isolation."], images: [] })?.chemin).toBe("voix.texte");
  });
  test("rien de connu sous le pointeur, et jamais une consigne ou un réglage", () => {
    expect(champVise(site, { textes: ["ailleurs", ""], images: ["/media/x/logo.png"] })).toBeNull();
    expect(champVise({ type: "libre", duree: 5, intention: "Une grille", props: { a: "Une grille" } } as Scene, { textes: ["Une grille"], images: [] })?.chemin).toBeUndefined();
  });
});

test("scènes à l'image : pendant une transition, celle qui entre d'abord", () => {
  const f = { scenes: [{ duree: 2 }, { duree: 3 }] };
  expect(scenesAImage(f, 10)).toEqual([0]);
  expect(scenesAImage(f, 58)).toEqual([1, 0]);
  expect(scenesAImage(f, 70)).toEqual([1]);
});

test("amorce de la demande : le texte cité, coupé s'il est long, vide pour une image sans nom", () => {
  const t = { texte: (v: string) => `« ${v} » : `, image: "L’image : " };
  expect(amorce({ chemin: "titre", valeur: "Sol", rang: 0 }, t)).toBe("« Sol » : ");
  expect(amorce({ chemin: "texte", valeur: "a".repeat(120), rang: 0 }, t).length).toBeLessThan(75);
  expect(amorce({ chemin: "cartes.0.image", valeur: "images/a.png", rang: -1 }, t)).toBe("L’image : ");
});

test("un texte cité du film ne fait pas passer la demande pour un réglage du film entier", () => {
  expect(demandeGlobale("« Cours de musique » : plus court")).toBeNull();
  expect(demandeGlobale("“Music in any format”: shorter")).toBeNull();
  expect(demandeGlobale("« Sol » : change la musique")).toContain("musique");
});
