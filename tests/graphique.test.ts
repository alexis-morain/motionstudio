import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { ajusterDurees, chiffresNonSources, extraitsChiffres, textesDeScene } from "../src/storyboard/controles";
import { echelleGraphique, formaterValeur, LARGEUR_CARACTERE, lignesBarres, nombreDeLignes, orientationBarres, partsAnneau, tailleEtiquettes } from "../src/scenes/graphiques-calcul";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 4, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };
const barres = { type: "graphique", duree: 5, titre: "Outils référencés", forme: "barres", unite: "",
  series: [{ etiquette: "Compta", valeur: 120 }, { etiquette: "CRM", valeur: 85 }, { etiquette: "Facturation", valeur: 1.5 }] };
const etapes = { type: "etapes", duree: 5, titre: "Comment ça marche", etapes: [
  { titre: "Cherchez", detail: "Un besoin, une catégorie", icone: "recherche" }, { titre: "Comparez", icone: "graphique" }, { titre: "Choisissez", icone: "coche" },
] };

describe("scène graphique", () => {
  test("schéma : 2 à 6 valeurs, une forme parmi barres, courbe, anneau, compteurs", () => {
    expect(film.parse({ da, scenes: [barres, fin] }).scenes[0]).toMatchObject({ forme: "barres" });
    expect(() => film.parse({ da, scenes: [{ ...barres, series: [barres.series[0]] }, fin] })).toThrow();
    expect(() => film.parse({ da, scenes: [{ ...barres, forme: "camembert3d" }, fin] })).toThrow();
    expect(() => film.parse({ da, scenes: [{ ...barres, forme: "anneau", series: [{ etiquette: "A", valeur: -2 }, { etiquette: "B", valeur: 3 }] }, fin] })).toThrow();
  });

  test("ses chiffres passent par le contrôle des chiffres sourcés", () => {
    const f = film.parse({ da, scenes: [barres, fin] });
    expect(textesDeScene(f.scenes[0])).toEqual(["Outils référencés", "Compta 120", "CRM 85", "Facturation 1,5"]);
    expect(chiffresNonSources(f, "120 outils en compta, 85 en CRM et 1,5 en facturation")).toEqual([]);
    expect(chiffresNonSources(f, "120 outils en compta, 85 en CRM")).toEqual(["1,5"]);
  });

  test("valeurs au format français, unité gardée", () => {
    expect(formaterValeur(1200, "€")).toBe("1 200 €");
    expect(formaterValeur(98, "%")).toBe("98 %");
    expect(formaterValeur(4.5, "/5")).toBe("4,5/5");
    expect(formaterValeur(3, "")).toBe("3");
  });

  test("échelle : la plus grande valeur remplit l'axe, zéro en bas", () => {
    expect(echelleGraphique([120, 85, 30])).toEqual({ min: 0, max: 120 });
    expect(echelleGraphique([0, 0])).toEqual({ min: 0, max: 1 });
  });

  test("anneau : parts qui somment à un tour", () => {
    const p = partsAnneau([1, 1, 2]);
    expect(p.map((x) => x.part)).toEqual([0.25, 0.25, 0.5]);
    expect(p.at(-1)!.debut + p.at(-1)!.part).toBeCloseTo(1, 9);
  });

  test("durée bornée pour laisser le temps de lire", () => {
    const f = film.parse({ da, scenes: [{ ...barres, duree: 15 }, fin] });
    expect(ajusterDurees(f).film.scenes[0].duree).toBeLessThanOrEqual(7);
  });
});

describe("scène étapes", () => {
  test("schéma : 2 à 5 étapes, icônes du kit", () => {
    expect(film.parse({ da, scenes: [etapes, fin] }).scenes[0]).toMatchObject({ type: "etapes" });
    expect(() => film.parse({ da, scenes: [{ ...etapes, etapes: [etapes.etapes[0]] }, fin] })).toThrow();
    expect(() => film.parse({ da, scenes: [{ ...etapes, etapes: [...etapes.etapes, { titre: "X", icone: "licorne" }] }, fin] })).toThrow();
  });

  test("textes : titre puis chaque étape", () => {
    const f = film.parse({ da, scenes: [etapes, fin] });
    expect(textesDeScene(f.scenes[0])).toEqual(["Comment ça marche", "Cherchez Un besoin, une catégorie", "Comparez", "Choisissez"]);
  });
});

describe("extraits chiffrés du site (pour le prompt du storyboard)", () => {
  const texte = `Parcourir :Productivité154Marketing & Acquisition155Intelligence Artificielle85 {"@type":"ItemList","numberOfItems":24,"position":1} Surfer. Essai gratuit 7 jours.Version perso dès 3,99 $ par mois. ((a,b)=>{let i=2;})`;
  test("les nombres de la page arrivent avec leur contexte, le code (JSON, scripts) non", () => {
    const e = extraitsChiffres(texte);
    const tout = e.join(" | ");
    for (const n of ["Productivité154", "Acquisition155", "Artificielle85", "7 jours", "3,99 $"]) expect(tout).toContain(n);
    expect(tout).not.toContain("numberOfItems");
    expect(tout).not.toContain("let i");
  });
  test("extraits voisins fusionnés, nombre d'extraits borné", () => {
    expect(extraitsChiffres(texte).filter((x) => x.includes("154")).length).toBe(1);
    expect(extraitsChiffres(Array.from({ length: 200 }, (_, i) => `Ligne ${i} de texte ordinaire assez longue pour séparer.`).join(" "), 10)).toHaveLength(10);
    expect(extraitsChiffres("Aucun nombre ici.")).toEqual([]);
    expect(extraitsChiffres(Array.from({ length: 400 }, (_, i) => `Ligne ${i} de texte ordinaire assez longue pour séparer.`).join(" ")).join(" | ").length).toBeLessThanOrEqual(5000);
  });
});

test("le prompt du storyboard reçoit les extraits chiffrés de la page (graphique sourcé possible)", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { genererStoryboard } = await import("../src/storyboard/generer");
  const dossier = mkdtempSync(join(tmpdir(), "ms-extraits-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
    paragraphes: [], texteSource: "Catégories populairesProductivité154Marketing & Acquisition155", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" } }));
  const prompts: string[] = [];
  const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "Voir exemple.fr" };
  await genererStoryboard(dossier, "", (p) => { prompts.push(p); return JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Une ligne."] }, fin] }); }, undefined, async () => []);
  expect(prompts[0]).toContain("Productivité154Marketing & Acquisition155");
  // Premier usage (8/12) : deux essais refusés sur une étiquette de plus de 24 caractères (« Intelligence artificielle & … »),
  // limite du schéma que le prompt ne donnait pas.
  const { scene } = await import("../src/film/schema");
  const max = (scene.options.find((o) => o.shape.type.value === "graphique")!.shape.series.element.shape.etiquette as unknown as { maxLength: number }).maxLength;
  expect(max).toBe(24);
  expect(prompts[0]).toMatch(new RegExp(`"etiquette": 1 à 3 mots, ${max} caractères au plus`));
});

describe("taille des étiquettes du graphique", () => {
  test("le mot le plus long de toutes les étiquettes tient dans sa colonne", () => {
    const t = tailleEtiquettes(["Productivité", "Automatisation & No-code", "IA"], 200, 30);
    expect(t * 0.62 * "Automatisation".length).toBeLessThanOrEqual(200);
    expect(t).toBeGreaterThan(20);
  });
  test("étiquettes courtes : la taille voulue ; jamais sous le plancher", () => {
    expect(tailleEtiquettes(["Lun", "Mar"], 200, 30)).toBe(30);
    expect(tailleEtiquettes(["Électroencéphalographies"], 120, 30)).toBe(20);
  });
});

describe("barres : colonnes ou lignes selon la place des étiquettes", () => {
  const categories = ["Marketing & Acquisition", "Productivité", "Automatisation & No-code", "IA", "Développement & Tech", "Collaboration"];
  test("étiquettes courtes en colonnes, longues en lignes quand la colonne les rend illisibles", () => {
    expect(orientationBarres(["Compta", "CRM", "Facturation"], 280, 32, 28)).toBe("colonnes");
    expect(orientationBarres(categories, 150, 32, 28)).toBe("lignes");
  });
  test("lignes en 9:16 : étiquettes de 28 px au moins, aucun mot plus large que sa colonne, tout tient dans la zone", () => {
    const valeurs = ["155", "154", "90", "85", "80", "75"];
    const d = lignesBarres(categories, valeurs, { l: 900, h: 1080 }, { voulue: 36, plancher: 28, tailleValeur: 40 });
    expect(d.taille).toBeGreaterThanOrEqual(28);
    const plusLong = Math.max(...categories.flatMap((e) => e.split(/\s+/)).map((m) => m.length)); // « No-code » reste entier
    expect(plusLong * LARGEUR_CARACTERE * d.taille).toBeLessThanOrEqual(d.colonneEtiquette);
    expect(d.lignes * d.taille * 1.15).toBeLessThanOrEqual(d.hauteurLigne);
    expect(d.hauteurLigne * categories.length).toBeLessThanOrEqual(1080);
    expect(d.colonneEtiquette + d.ecart + d.barreMax + d.largeurValeur).toBeLessThanOrEqual(900);
    expect(d.barreMax).toBeGreaterThan(200);
  });
  test("lignes en 16:9 : même garantie dans une zone plus basse", () => {
    const d = lignesBarres(categories, ["155", "154", "90", "85", "80", "75"], { l: 1000, h: 700 }, { voulue: 30, plancher: 24, tailleValeur: 36 });
    expect(d.taille).toBeGreaterThanOrEqual(24);
    expect(d.lignes * d.taille * 1.15).toBeLessThanOrEqual(d.hauteurLigne);
    expect(d.hauteurLigne * 6).toBeLessThanOrEqual(700);
  });
  test("un mot composé (« No-code ») tient entier dans sa colonne", () => {
    const d = lignesBarres(["Business-intelligence-avancée", "IA"], ["1", "2"], { l: 900, h: 400 }, { voulue: 36, plancher: 20, tailleValeur: 40 });
    expect(29 * LARGEUR_CARACTERE * d.taille).toBeLessThanOrEqual(d.colonneEtiquette);
  });
  test("un mot de 24 caractères (le plus long permis) tient à 28 px en 9:16 : la colonne s'élargit", () => {
    const d = lignesBarres(["Électroencéphalographies", "IA"], ["1", "2"], { l: 900, h: 1080 }, { voulue: 36, plancher: 28, tailleValeur: 40 });
    expect(d.taille).toBeGreaterThanOrEqual(28);
    expect(24 * LARGEUR_CARACTERE * d.taille).toBeLessThanOrEqual(d.colonneEtiquette);
    expect(d.colonneEtiquette).toBeLessThanOrEqual(900 * 0.55);
  });
  test("passage à la ligne estimé par mots", () => {
    expect(nombreDeLignes("Automatisation & No-code", 16 * LARGEUR_CARACTERE * 10, 10)).toBe(2);
    expect(nombreDeLignes("IA", 100, 10)).toBe(1);
  });
});
