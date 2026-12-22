import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { etudier, type Etude } from "../src/etude/etudier";
import { contraste } from "../src/etude/couleurs";

// Test d'intégration : Playwright sur un site local aux valeurs connues.
const url = pathToFileURL(resolve(import.meta.dir, "fixtures/site/index.html")).href;
let dossier: string;
let etude: Etude;

beforeAll(async () => {
  dossier = mkdtempSync(join(tmpdir(), "etude-"));
  etude = await etudier(url, dossier);
}, 60_000);

const dimensions = (f: string) => {
  const r = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]);
  return r.stdout.toString().trim();
};

describe("étude d'un site", () => {
  test("relève les textes", () => {
    expect(etude.langue).toBe("fr");
    expect(etude.titre).toBe("Atelier Test, menuiserie à Tours");
    expect(etude.description).toBe("Menuiserie sur mesure à Tours depuis 1998.");
    expect(etude.h1).toBe("Des escaliers en chêne, posés en une semaine");
    expect(etude.h2).toEqual(["Fabriqué dans notre atelier", "Un seul interlocuteur", "Ils nous ont fait confiance"]);
    expect(etude.boutons).toContain("Demander un devis");
    expect(etude.texteSource).toContain("450 chantiers");
  });

  test("tire la palette : fond de page, couleur des titres, accent des boutons", () => {
    expect(etude.palette).toEqual({ fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" });
  });

  test("relève la charte enrichie : cartes, boutons, texte secondaire, palette", () => {
    expect(etude.charte).toMatchObject({ surface: "#ffffff", bordure: "#e4ddd0", texteSecondaire: "#6b6b6b", rayon: { bouton: 6, carte: 16 }, ombre: "douce" });
    expect(etude.charte?.palette?.[0]).toBe("#d9480f");
    expect(etude.charte?.palette).toContain("#1a1a2e");
  });

  test("lit les variables du thème sombre (.dark), converties en #rrggbb", () => {
    expect(etude.sombre?.fond).toMatch(/^#[0-9a-f]{6}$/);
    expect(etude.sombre?.texte).toMatch(/^#[0-9a-f]{6}$/);
    expect(contraste(etude.sombre!.fond!, etude.sombre!.texte!)).toBeGreaterThan(10);
    expect(etude.sombre?.accent).toMatch(/^#[0-9a-f]{6}$/);
  });

  test("récupère la police du site depuis son @font-face", () => {
    expect(etude.police?.famille).toBe("Fausse Police");
    expect(etude.policeSource).toBe("site");
    const fichier = etude.police?.fichiers[0];
    expect(fichier?.poids).toBe("300 900");
    expect(existsSync(join(dossier, fichier!.chemin))).toBe(true);
  });

  test("enregistre le logo de l'en-tête", () => {
    expect(etude.logo).toBe("logo.png");
    expect(existsSync(join(dossier, "logo.png"))).toBe(true);
  });

  test("capture le site en desktop et en mobile", () => {
    const [l, h] = dimensions(join(dossier, etude.captures!.desktop)).split(",").map(Number);
    expect(l).toBe(1440);
    expect(h).toBeGreaterThanOrEqual(2100); // toute la page (3 sections de 700 px), plafonnée à 3200
    expect(h).toBeLessThanOrEqual(3200);
    expect(dimensions(join(dossier, etude.captures!.mobile)).split(",")[0]).toBe("780");
  });

  test("découpe les sections de la page, une image par titre de section", () => {
    expect(etude.sections.map((x) => x.titre)).toEqual(["Fabriqué dans notre atelier", "Un seul interlocuteur", "Ils nous ont fait confiance"]);
    for (const x of etude.sections) {
      expect(existsSync(join(dossier, x.image))).toBe(true);
      const [l, h] = dimensions(join(dossier, x.image)).split(",").map(Number);
      expect(l).toBe(1440);
      expect(h).toBeGreaterThan(200);
      expect(h).toBeLessThanOrEqual(900);
    }
  });

  test("relève les citations de clients avec leur auteur", () => {
    expect(etude.citations).toEqual([
      { texte: "Notre escalier a été posé en quatre jours, sans une trace dans la maison.", auteur: "Claire M., Joué-lès-Tours" },
      { texte: "Un travail propre, livré à la date annoncée.", auteur: "Marc D., Tours" },
    ]);
  });

  test("écrit etude.json dans le dossier", () => {
    expect(existsSync(join(dossier, "etude.json"))).toBe(true);
  });
});
