import { describe, expect, test } from "bun:test";
import { charte } from "../src/film/charte";
import { film } from "../src/film/schema";
import { choisirCharte, classerOmbre, type ObservationsCharte } from "../src/etude/couleurs";

const palette = { fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" };

describe("ombre d'un site, ramenée à trois niveaux", () => {
  test("aucune, douce ou marquée selon le flou et l'opacité", () => {
    expect(classerOmbre("none")).toBe("aucune");
    expect(classerOmbre("")).toBe("aucune");
    expect(classerOmbre("rgba(0, 0, 0, 0.1) 0px 1px 3px 0px")).toBe("douce");
    expect(classerOmbre("rgba(0, 0, 0, 0.3) 0px 20px 40px -10px")).toBe("marquee");
    // Plusieurs ombres : la plus forte compte.
    expect(classerOmbre("rgba(0, 0, 0, 0.05) 0px 1px 2px 0px, rgba(0, 0, 0, 0.25) 0px 24px 48px 0px")).toBe("marquee");
  });
});

describe("charte relevée sur un site", () => {
  const obs: ObservationsCharte = {
    cartes: [
      { fond: "rgb(255, 255, 255)", bordure: "rgb(228, 221, 208)", rayon: 16, ombre: "rgba(0, 0, 0, 0.08) 0px 2px 6px 0px", aire: 90_000 },
      { fond: "rgb(255, 255, 255)", bordure: "rgb(228, 221, 208)", rayon: 16, ombre: "rgba(0, 0, 0, 0.08) 0px 2px 6px 0px", aire: 90_000 },
      { fond: "rgb(240, 240, 240)", bordure: null, rayon: 4, ombre: "none", aire: 20_000 },
    ],
    boutons: [{ rayon: 6, hauteur: 48 }, { rayon: 6, hauteur: 48 }, { rayon: 24, hauteur: 48 }],
    secondaires: [{ couleur: "rgb(107, 107, 107)", poids: 400 }, { couleur: "rgb(26, 26, 46)", poids: 50 }],
    couleurs: [
      { couleur: "rgb(247, 243, 234)", poids: 1000 }, { couleur: "rgb(217, 72, 15)", poids: 300 }, { couleur: "rgb(26, 26, 46)", poids: 200 },
      { couleur: "rgb(219, 75, 18)", poids: 100 }, { couleur: "rgb(42, 157, 143)", poids: 80 }, { couleur: "rgb(255, 255, 255)", poids: 60 },
    ],
  };

  test("surface, bordure et ombre des cartes, pondérées par leur surface", () => {
    const c = choisirCharte(obs, palette);
    expect(c.surface).toBe("#ffffff");
    expect(c.bordure).toBe("#e4ddd0");
    expect(c.ombre).toBe("douce");
  });

  test("rayons médians des boutons et des cartes ; un bouton en pilule vaut 999", () => {
    expect(choisirCharte(obs, palette).rayon).toEqual({ bouton: 6, carte: 16 });
    const pilules = choisirCharte({ ...obs, boutons: [{ rayon: 24, hauteur: 48 }, { rayon: 9999, hauteur: 40 }] }, palette);
    expect(pilules.rayon?.bouton).toBe(999);
  });

  test("texte secondaire : la couleur des paragraphes, si elle diffère du texte et reste lisible", () => {
    expect(choisirCharte(obs, palette).texteSecondaire).toBe("#6b6b6b");
    const pale = choisirCharte({ ...obs, secondaires: [{ couleur: "rgb(235, 232, 225)", poids: 100 }] }, palette);
    expect(pale.texteSecondaire).toBeUndefined();
  });

  test("palette de 6 couleurs au plus : l'accent d'abord, sans doublon proche ni le fond", () => {
    const p = choisirCharte(obs, palette).palette!;
    expect(p[0]).toBe("#d9480f");
    expect(p).toContain("#2a9d8f");
    expect(p).toContain("#1a1a2e");
    expect(p).not.toContain("#db4b12"); // trop proche de l'accent
    expect(p).not.toContain("#f7f3ea"); // le fond n'est pas une couleur de série
    expect(p.length).toBeLessThanOrEqual(6);
  });

  test("rien d'observé : les champs restent vides, la palette part de l'accent et du texte", () => {
    const c = choisirCharte({ cartes: [], boutons: [], secondaires: [], couleurs: [] }, palette);
    expect(c).toEqual({ palette: ["#d9480f", "#1a1a2e"] });
  });
});

describe("charte du film : valeurs prêtes à l'emploi", () => {
  test("sans enrichissement, les valeurs d'avant le lot 0.3 (les anciens films rendent à l'identique)", () => {
    const c = charte(palette);
    expect(c).toMatchObject({
      surface: "#ffffff", barre: "#f1f1f3", pastilles: "#d3d3d8", anneau: "0 0 0 1px rgba(0,0,0,0.08)",
      texteSecondaire: "#1a1a2e", opaciteSecondaire: 0.8, rayonCarte: 14, rayonFenetre: 18, rayonBouton: 999,
      ombreCarte: "0 30px 70px -24px rgba(0,0,0,0.35)", ombreFenetre: "0 40px 90px -30px rgba(0,0,0,0.3)", ombreEtiquette: "0 18px 40px -16px rgba(0,0,0,0.35)",
    });
    expect(c.palette).toHaveLength(6);
    expect(c.palette[0]).toBe("#d9480f");
  });

  test("avec la charte d'un site : couleurs, rayons à l'échelle du film, ombre douce", () => {
    const c = charte({ ...palette, surface: "#ffffff", bordure: "#e4ddd0", texteSecondaire: "#6b6b6b", rayon: { bouton: 6, carte: 15 }, ombre: "douce", palette: ["#d9480f", "#2a9d8f"] });
    expect(c.anneau).toBe("0 0 0 1px #e4ddd0");
    expect(c.texteSecondaire).toBe("#6b6b6b");
    expect(c.opaciteSecondaire).toBe(1);
    expect(c.rayonCarte).toBe(20); // 15 px sur un site de 1440 px, 20 px sur 1920
    expect(c.rayonBouton).toBe(8);
    expect(c.ombreCarte).not.toBe("0 30px 70px -24px rgba(0,0,0,0.35)");
    expect(c.palette.slice(0, 2)).toEqual(["#d9480f", "#2a9d8f"]);
    expect(c.palette).toHaveLength(6);
  });

  test("ombre aucune : pas d'ombre portée, l'anneau de bordure reste", () => {
    const c = charte({ ...palette, ombre: "aucune" });
    expect(c.ombreCarte).toBe("none");
    expect(c.ombreEtiquette).toBe("none");
    expect(c.anneau).toBe("0 0 0 1px rgba(0,0,0,0.08)");
  });

  test("un ancien storyboard.json, sans les nouveaux champs, se lit toujours", () => {
    const ancien = {
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
      scenes: [{ type: "fin", duree: 4, marque: "M", phrase: "P.", cta: "m.fr" }],
    };
    const f = film.parse(ancien);
    expect(f.da.surface).toBeUndefined();
    expect(charte(f.da).rayonBouton).toBe(999);
  });

  test("le schéma refuse une charte invalide", () => {
    const base = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
    const avec = (da: object) => film.safeParse({ da: { ...base, ...da }, scenes: [{ type: "fin", duree: 4, marque: "M", phrase: "P.", cta: "m.fr" }] }).success;
    expect(avec({ ombre: "énorme" })).toBe(false);
    expect(avec({ palette: Array(7).fill("#000000") })).toBe(false);
    expect(avec({ surface: "blanc" })).toBe(false);
    expect(avec({ rayon: { bouton: 6, carte: 16 }, ombre: "douce", palette: ["#000000"] })).toBe(true);
  });
});
