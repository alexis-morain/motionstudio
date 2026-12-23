import { describe, expect, test } from "bun:test";
import { construirePreuve, dureeLisible, essaisDepuisCouts, phrasePreuve, lienCreer, type Preuve } from "../src/exemples/preuve";
import type { Couts } from "../src/couts-commun";
import { FPS } from "../src/film/schema";
import { FPS_FILM } from "../src/exemples/preuve";

test("FPS recopié pour le site : le même que le moteur", () => { expect(FPS_FILM).toBe(FPS); });

const ligne = (quoi: string, cout: number, poste: "claude" | "musique" = "claude") =>
  ({ date: "2026-12-23T10:00:00.000Z", quoi, poste, fournisseur: "Claude Code de l'utilisateur (facturé à l'utilisateur)", cout, devise: "USD" });

describe("essaisDepuisCouts", () => {
  test("compte le dernier essai du storyboard et les appels", () => {
    const c: Couts = { postes: [ligne("storyboard (essai 1)", 0.2), ligne("storyboard (essai 2)", 0.25)] };
    expect(essaisDepuisCouts(c)).toEqual({ storyboard: 2, libre: 0, retouches: 0, appels: 2 });
  });
  test("scènes libres : essais d'écriture, pas les relectures", () => {
    const c: Couts = { postes: [ligne("storyboard (essai 1)", 0.2), ligne("scène libre 3, écriture (essai 1, sonnet)", 0.1),
      ligne("scène libre 3, relecture (essai 1)", 0.1), ligne("scène libre 3, écriture (essai 2, sonnet)", 0.1), ligne("retouche de la scène 2 (essai 1)", 0.05)] };
    expect(essaisDepuisCouts(c)).toEqual({ storyboard: 1, libre: 2, retouches: 1, appels: 5 });
  });
  test("sans coût noté : zéro partout", () => {
    expect(essaisDepuisCouts({ postes: [] })).toEqual({ storyboard: 0, libre: 0, retouches: 0, appels: 0 });
  });
});

describe("dureeLisible", () => {
  test("secondes et minutes, FR et EN", () => {
    expect(dureeLisible(45, "fr")).toBe("45 s");
    expect(dureeLisible(130, "fr")).toBe("2 min 10");
    expect(dureeLisible(120, "fr")).toBe("2 min");
    expect(dureeLisible(130, "en")).toBe("2 min 10 s");
    expect(dureeLisible(59.6, "fr")).toBe("1 min");
  });
});

const base = () => construirePreuve({
  slug: "lancement-motionstudio", titre: "MotionStudio", modele: "lancement", format: "16:9",
  source: { type: "site", url: "https://motionstudio.morain.fr" },
  journal: [
    { etape: "étude et storyboard", commande: "bun scripts/ms.ts film https://motionstudio.morain.fr films/ex --modele lancement", debut: "2026-12-23T10:00:00.000Z", secondes: 71.4, code: 0 },
    { etape: "rendu", commande: "bun scripts/ms.ts rendre films/ex --musique wallpaper", debut: "2026-12-23T10:02:00.000Z", secondes: 48.2, code: 0 },
  ],
  couts: { postes: [ligne("storyboard (essai 1)", 0.21), ligne("musique catalogue", 0, "musique")] },
  rendu: { images: 750, secondesDeCalcul: 41 },
  retouches: [],
  fonctions: ["captures réelles", "musique"],
  lint: [],
});

describe("construirePreuve", () => {
  test("additionne les étapes réussies et sépare coût réel et équivalent API", () => {
    const p = base();
    expect(p.totalSecondes).toBeCloseTo(119.6, 5);
    expect(p.coutReel).toBe(0);
    expect(p.coutEquivalentApi).toBeCloseTo(0.21, 5);
    expect(p.statut).toBe("brut");
    expect(p.dureeFilm).toBe(25);
    expect(p.commandes).toHaveLength(2);
    expect(p.essais.storyboard).toBe(1);
  });
  test("une étape en échec reste au journal et compte dans le temps", () => {
    const p = construirePreuve({ ...entree(), journal: [...entree().journal, { etape: "rendu", commande: "x", debut: "2026-12-23T10:05:00.000Z", secondes: 10, code: 1 }] });
    expect(p.totalSecondes).toBeCloseTo(129.6, 5);
    expect(p.etapes.filter((e) => e.code !== 0)).toHaveLength(1);
  });
  test("une retouche déclarée rend le film retouché", () => {
    const p = construirePreuve({ ...entree(), retouches: ["accroche raccourcie à la main dans storyboard.json"] });
    expect(p.statut).toBe("retouche");
  });
  test("coût réel : la dépense des fournisseurs payés à l'appel seulement", () => {
    const p = construirePreuve({ ...entree(), couts: { postes: [{ ...ligne("storyboard (essai 1)", 0.3), fournisseur: "API Anthropic (clé personnelle)" }] } });
    expect(p.coutReel).toBeCloseTo(0.3, 5);
  });
});

function entree() {
  return {
    slug: "x", titre: "X", modele: "lancement", format: "16:9" as const, source: { type: "brief" as const, fictive: true },
    journal: [{ etape: "étude et storyboard", commande: "a", debut: "2026-12-23T10:00:00.000Z", secondes: 71.4, code: 0 },
      { etape: "rendu", commande: "b", debut: "2026-12-23T10:02:00.000Z", secondes: 48.2, code: 0 }],
    couts: { postes: [] }, rendu: { images: 300, secondesDeCalcul: 20 }, retouches: [] as string[], fonctions: [], lint: [],
  };
}

describe("phrasePreuve", () => {
  test("FR : temps, essais, retouche", () => {
    expect(phrasePreuve(base(), "fr")).toBe("Fait en 2 min, 1 essai, sans retouche");
    const r: Preuve = { ...base(), statut: "retouche", retouches: ["a", "b"], essais: { ...base().essais, storyboard: 2 } };
    expect(phrasePreuve(r, "fr")).toBe("Fait en 2 min, 2 essais, 2 retouches");
  });
  test("EN", () => {
    expect(phrasePreuve(base(), "en")).toBe("Made in 2 min, 1 attempt, no edits");
  });
});

describe("lienCreer", () => {
  test("ouvre Nouveau film avec le modèle, jamais le film", () => {
    const l = lienCreer({ modele: "social", format: "9:16", duree: 15, source: "brief", voix: "mac:Thomas", brief: "Une appli de lecture",
      briefGuide: { histoire: "Une lectrice perd le fil", rythme: "", look: "", fin: "" } });
    expect(l.startsWith("#/nouveau?")).toBe(true);
    const p = new URLSearchParams(l.slice("#/nouveau?".length));
    expect(p.get("modele")).toBe("social");
    expect(p.get("format")).toBe("9:16");
    expect(p.get("duree")).toBe("15");
    expect(p.get("source")).toBe("brief");
    expect(p.get("histoire")).toBe("Une lectrice perd le fil");
    expect(p.has("rythme")).toBe(false);
    expect(p.get("voix")).toBe("mac:Thomas");
  });
});
