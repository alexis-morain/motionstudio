// Premier usage, défaut 6 : un film depuis le kit SaaS Radar n'avait aucune image. Le kit garde captures et images
// (depuis l'étude qui l'a créé, ou ajoutées), et un film depuis la marque peut faire des scènes site, mobile, image.
import { afterAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ajouterImagesMarque, ecrireMarque, etudeDepuisMarque, lireMarque, marqueDepuisEtude } from "../src/marques/marque";
import { assembler } from "../src/storyboard/generer";
import { promptStoryboard, etudePourPrompt } from "../src/prompts/storyboard";

const FIXTURE = join(import.meta.dir, "fixtures/site");
const PNG = join(FIXTURE, "logo.png");
const tmp = mkdtempSync(join(tmpdir(), "marque-images-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function filmEtudie(nom: string) {
  const d = join(tmp, nom);
  mkdirSync(join(d, "captures"), { recursive: true });
  mkdirSync(join(d, "images"), { recursive: true });
  for (const c of ["captures/desktop.png", "captures/mobile.png", "images/equipe.png", "logo.png"]) copyFileSync(PNG, join(d, c));
  writeFileSync(join(d, "etude.json"), JSON.stringify({
    url: "https://acme.test", date: "2026-12-07T00:00:00.000Z", langue: "fr", titre: "Acme", description: "Des outils",
    h1: "Acme", h2: [], paragraphes: [], boutons: [], texteSource: "Acme existe depuis 2019.",
    palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" }, police: null, policeSource: "repli",
    logo: "logo.png", logoFond: null, captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
    images: [{ image: "images/equipe.png", alt: "L'équipe à l'atelier" }], sections: [], citations: [],
  }));
  return d;
}

describe("kit de marque avec images", () => {
  test("le kit créé depuis une étude garde ses captures, ses images et l'adresse du site", () => {
    const racine = join(tmp, "marques1");
    const m = marqueDepuisEtude(filmEtudie("f1"), "acme", racine);
    expect(m.site).toEqual({ url: "https://acme.test", captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" } });
    expect(m.images).toEqual([{ chemin: "images/equipe.png", alt: "L'équipe à l'atelier" }]);
    for (const c of ["captures/desktop.png", "captures/mobile.png", "images/equipe.png"]) expect(existsSync(join(racine, "acme", c))).toBe(true);
  });

  test("on ajoute à un kit existant les captures d'un film ou une image seule, sans toucher au reste", () => {
    const racine = join(tmp, "marques2");
    ecrireMarque("acme", { nom: "Acme", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" }, faits: [{ texte: "Fait", source: "Alexis", date: "2026-12-08" }] }, racine);
    ajouterImagesMarque("acme", [filmEtudie("f2")], racine);
    copyFileSync(PNG, join(tmp, "photo atelier.png"));
    ajouterImagesMarque("acme", [join(tmp, "photo atelier.png")], racine, { alt: "Photo de l'atelier" });
    const m = lireMarque("acme", racine);
    expect(m.faits.length).toBe(1);
    expect(m.site?.captures).toEqual({ desktop: "captures/desktop.png", mobile: "captures/mobile.png" });
    expect(m.images.map((i) => i.alt)).toEqual(["L'équipe à l'atelier", "Photo de l'atelier"]);
    expect(m.images[1].chemin).toMatch(/^images\/photo-atelier(-\d+)?\.png$/);
    expect(existsSync(join(racine, "acme", m.images[1].chemin))).toBe(true);
  });

  test("le film depuis la marque reçoit captures et images, et le storyboard peut poser site, mobile et image", () => {
    const racine = join(tmp, "marques3");
    marqueDepuisEtude(filmEtudie("f3"), "acme", racine);
    const film = join(tmp, "film-marque");
    mkdirSync(film);
    const e = etudeDepuisMarque("acme", film, racine, { brief: "Présenter Acme" });
    expect(e.captures).toEqual({ desktop: "captures/desktop.png", mobile: "captures/mobile.png" });
    expect(e.images).toEqual([{ image: "images/equipe.png", alt: "L'équipe à l'atelier" }] as never);
    expect(e.url).toBe("https://acme.test");
    for (const c of ["captures/desktop.png", "captures/mobile.png", "images/equipe.png"]) expect(existsSync(join(film, c))).toBe(true);
    const p = promptStoryboard({ etude: etudePourPrompt(e), brief: "Présenter Acme", options: {} });
    expect(p).toContain('"site" (capture de la page');
    expect(p).toContain("1. L'équipe à l'atelier");
    const f = assembler(e, { scenes: [
      { type: "site", duree: 5, titre: "Acme", capture: "x", defilement: 0.4 },
      { type: "image", duree: 4, titre: "L'atelier", image: 1 },
      { type: "fin", duree: 4, marque: "Acme", phrase: "Merci.", cta: "acme.test" },
    ] });
    expect(f.scenes[0]).toMatchObject({ capture: "captures/desktop.png" });
    expect(f.scenes[1]).toMatchObject({ image: "images/equipe.png" });
  });

  test("un kit sans captures donne toujours un film sans site", () => {
    const racine = join(tmp, "marques4");
    ecrireMarque("nu", { nom: "Nu", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" } }, racine);
    const film = join(tmp, "film-nu");
    mkdirSync(film);
    expect(etudeDepuisMarque("nu", film, racine).captures).toBeNull();
  });
});
