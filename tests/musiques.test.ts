import { describe, expect, test } from "bun:test";
import { lireMusiques } from "../src/musiques";

describe("catalogue des musiques (musiques/musiques.json)", () => {
  test("le catalogue livré se lit et donne les 3 pistes", () => {
    expect(Object.keys(lireMusiques()).sort()).toEqual(["daily-beetle", "inspired", "wallpaper"]);
  });

  test("une piste sans crédit est refusée avec un message clair", () => {
    expect(() => lireMusiques({ x: { titre: "X", fichier: "x.mp3", caractere: "", source: "" } })).toThrow(/musiques\.json[\s\S]*credit/);
  });

  test("le nom d'une piste est un identifiant simple", () => {
    expect(() => lireMusiques({ "Ma Piste": { titre: "X", fichier: "x.mp3", credit: "c", caractere: "", source: "" } })).toThrow(/nom/);
  });

  test("la source est facultative (piste fournie à la main)", () => {
    expect(lireMusiques({ perso: { titre: "Perso", fichier: "perso.mp3", credit: "Musique d'Alexis" } }).perso.source).toBe("");
  });
});
