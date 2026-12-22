// Premier usage, défaut 9 : la copie d'un film pour un autre format se faisait à la main (cp -R puis ménage).
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copierFilm } from "../src/copier";
import { ajouterPoste, lireCouts } from "../src/couts";

function filmRendu() {
  const r = mkdtempSync(join(tmpdir(), "ms-copier-"));
  const d = join(r, "usage-4x5");
  for (const x of ["captures", "voix", "libres/.essais", "rendus/v1", "exports", "images-controle", "polices"]) mkdirSync(join(d, x), { recursive: true });
  const ecrire = (n: string, t = "x") => writeFileSync(join(d, n), t);
  ecrire("storyboard.json", JSON.stringify({ format: "4:5", da: {}, scenes: [] }));
  ecrire("projet.json", JSON.stringify({ format: "4:5", brief: "b" }));
  ecrire("etude.json", "{}");
  ecrire("couts.json", JSON.stringify({ postes: [{ date: "2026-12-08", quoi: "musique", poste: "musique", fournisseur: "Lyria", cout: 0.04, devise: "USD" }] }));
  for (const n of ["film.mp4", "rendu.json", "planche.png", "vignette.jpg", "lint.json", "film.srt", "film.vtt", "log-rendu.txt", "captures/desktop.png", "voix/a.wav", "libres/03-x.tsx", "libres/.essais/e1.png", "rendus/v1/film.mp4", "exports/film-9x16.mp4", "images-controle/1.png", "musique.mp3", "logo.png"]) ecrire(n);
  return { r, d };
}

describe("ms copier", () => {
  test("copie sans rendus, exports, film.mp4 ni contrôles ; format posé ; coûts remis à zéro avec la provenance", () => {
    const { r, d } = filmRendu();
    const c = join(r, "usage-9x16");
    copierFilm(d, c, { format: "9:16" });
    for (const n of ["storyboard.json", "etude.json", "captures/desktop.png", "voix/a.wav", "libres/03-x.tsx", "musique.mp3", "logo.png"]) expect(existsSync(join(c, n))).toBe(true);
    for (const n of ["film.mp4", "rendu.json", "planche.png", "vignette.jpg", "lint.json", "film.srt", "film.vtt", "log-rendu.txt", "rendus", "exports", "images-controle", "libres/.essais"]) expect(existsSync(join(c, n))).toBe(false);
    expect(JSON.parse(readFileSync(join(c, "storyboard.json"), "utf8")).format).toBe("9:16");
    expect(JSON.parse(readFileSync(join(c, "projet.json"), "utf8"))).toMatchObject({ format: "9:16", brief: "b" });
    const couts = JSON.parse(readFileSync(join(c, "couts.json"), "utf8"));
    expect(couts.postes).toEqual([]);
    expect(couts.provenance).toContain("usage-4x5");
    expect(couts.provenance).toContain("0,04");
    // L'original ne bouge pas.
    expect(existsSync(join(d, "film.mp4"))).toBe(true);
    expect(JSON.parse(readFileSync(join(d, "couts.json"), "utf8")).postes.length).toBe(1);
  });

  test("la provenance reste après une nouvelle dépense", () => {
    const { r, d } = filmRendu();
    const c = join(r, "copie");
    copierFilm(d, c, {});
    const apres = ajouterPoste(lireCouts(c), { quoi: "q", poste: "claude", fournisseur: "f", cout: 0, devise: "USD" });
    expect(apres.provenance).toContain("copie de");
  });

  test("copie d'une copie : la provenance d'origine (et ses dépenses) reste dans la chaîne", () => {
    const { r, d } = filmRendu();
    const c1 = join(r, "usage-9x16");
    const c2 = join(r, "usage-9x16-bis");
    copierFilm(d, c1, { format: "9:16" });
    writeFileSync(join(c1, "couts.json"), JSON.stringify(ajouterPoste(lireCouts(c1), { quoi: "images", poste: "images", fournisseur: "f", cout: 0.1, devise: "EUR" })));
    copierFilm(c1, c2, {});
    const p = JSON.parse(readFileSync(join(c2, "couts.json"), "utf8")).provenance as string;
    expect(p).toContain("usage-9x16");
    expect(p).toContain("usage-4x5");
    expect(p).toContain("0,04 USD");
    expect(p).toContain("0,10 EUR");
  });

  test("refuse une cible existante, un format inconnu, une source sans storyboard", () => {
    const { r, d } = filmRendu();
    expect(() => copierFilm(d, d, {})).toThrow(/existe/);
    expect(() => copierFilm(d, join(r, "a"), { format: "3:2" })).toThrow(/format/);
    expect(() => copierFilm(join(r, "rien"), join(r, "b"), {})).toThrow(/storyboard/);
  });
});
