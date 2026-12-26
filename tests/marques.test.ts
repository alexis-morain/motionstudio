import { afterAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film as Film } from "../src/film/schema";

const FIN = { type: "fin", duree: 3, marque: "Acme", phrase: "Merci", cta: "acme.test" };
import {
  consigneDeMarque, etudeDepuisMarque, lireMarque, listerMarques, marqueDepuisEtude, marqueSchema, sourcesDeMarque, validerSlug,
  ecrireMarque, nomCourt,
} from "../src/marques/marque";
import { chiffresNonSources, citationsNonSources } from "../src/storyboard/controles";

const FIXTURE = join(import.meta.dir, "fixtures/site");
const tmp = mkdtempSync(join(tmpdir(), "marques-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

// Un dossier de film tel que l'écrit l'étude d'un site (sans navigateur).
function filmEtudie(nom: string) {
  const d = join(tmp, nom);
  mkdirSync(join(d, "polices"), { recursive: true });
  copyFileSync(join(FIXTURE, "logo.png"), join(d, "logo.png"));
  copyFileSync(join(FIXTURE, "police.woff2"), join(d, "polices/acme-400.woff2"));
  writeFileSync(join(d, "etude.json"), JSON.stringify({
    url: "https://acme.test", date: "2026-12-07T00:00:00.000Z", langue: "fr", titre: "Acme", description: "Des outils",
    h1: "Acme", h2: [], paragraphes: [], boutons: [], texteSource: "Acme existe depuis 2019.",
    palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" },
    police: { famille: "Acme Sans", fichiers: [{ poids: "400", chemin: "polices/acme-400.woff2" }] }, policeSource: "site",
    logo: "logo.png", logoFond: "#222222", captures: null, images: [], sections: [], citations: [],
    charte: { surface: "#f5f5f5", rayon: { bouton: 999, carte: 12 }, ombre: "douce", palette: ["#ff5b2e", "#111111"] },
  }));
  return d;
}

describe("slug", () => {
  test("accepte minuscules, chiffres, tirets", () => {
    expect(() => validerSlug("acme-2")).not.toThrow();
  });
  test.each(["Acme", "a b", "../x", "a/b", "a_b", "", "-a", "é"])("refuse %p", (s) => {
    expect(() => validerSlug(s)).toThrow();
  });
});

describe("schéma", () => {
  const base = { nom: "Acme", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" } };
  test("minimum accepté, défauts posés", () => {
    const m = marqueSchema.parse(base);
    expect(m.faits).toEqual([]);
    expect(m.polices).toEqual([]);
    expect(m.logo).toBeNull();
    expect(m.voix).toBeNull();
    expect(m.musique).toBeNull();
    expect(m.ton).toBe("");
  });
  test("fait sans source ou couleur invalide refusés", () => {
    expect(() => marqueSchema.parse({ ...base, faits: [{ texte: "x", date: "2026-12-07" }] })).toThrow();
    expect(() => marqueSchema.parse({ ...base, charte: { ...base.charte, fond: "blanc" } })).toThrow();
  });
  test("voix, musique et charte enrichie acceptées", () => {
    const m = marqueSchema.parse({
      ...base, voix: { moteur: "mac", voix: "Thomas" }, musique: "generee",
      charte: { ...base.charte, rayon: { carte: 8 }, ombre: "aucune" },
    });
    expect(m.voix?.voix).toBe("Thomas");
    expect(m.charte.rayon?.carte).toBe(8);
  });
});

describe("étude -> marque -> étude", () => {
  const racine = join(tmp, "marques");
  const film = filmEtudie("film-a");

  test("enregistre la marque, copie logo et polices, faits vides", () => {
    const m = marqueDepuisEtude(film, "acme", racine);
    expect(m.nom).toBe("Acme");
    expect(m.faits).toEqual([]);
    expect(m.logo).toBe("logo.png");
    expect(m.charte.accent).toBe("#ff5b2e");
    expect(m.charte.ombre).toBe("douce");
    expect(m.polices[0].famille).toBe("Acme Sans");
    expect(existsSync(join(racine, "acme/logo.png"))).toBe(true);
    expect(existsSync(join(racine, "acme/polices/acme-400.woff2"))).toBe(true);
    expect(lireMarque("acme", racine).nom).toBe("Acme");
  });

  test("refuse d'écraser une marque existante sans consigne", () => {
    expect(() => marqueDepuisEtude(film, "acme", racine)).toThrow();
    expect(() => marqueDepuisEtude(film, "acme", racine, { ecraser: true })).not.toThrow();
  });

  test("l'écrasement garde les faits validés", () => {
    const m = lireMarque("acme", racine);
    ecrireMarque("acme", { ...m, faits: [{ texte: "100 clients", source: "Alexis", date: "2026-12-07" }] }, racine);
    const apres = marqueDepuisEtude(film, "acme", racine, { ecraser: true });
    expect(apres.faits).toHaveLength(1);
  });

  test("liste des marques", () => {
    marqueDepuisEtude(filmEtudie("film-b"), "beta", racine);
    mkdirSync(join(racine, "vide"), { recursive: true }); // dossier sans marque.json : ignoré
    expect(listerMarques(racine).map((x) => x.slug)).toEqual(["acme", "beta"]);
    expect(listerMarques(join(tmp, "inexistant"))).toEqual([]);
  });

  test("étude écrite depuis la marque, lisible par le storyboard", () => {
    const f2 = join(tmp, "film-depuis-marque");
    const e = etudeDepuisMarque("acme", f2, racine, { titre: "Lancement", brief: "Un film court" });
    const lu = JSON.parse(readFileSync(join(f2, "etude.json"), "utf8"));
    expect(lu.captures).toBeNull();
    expect(lu.titre).toBe("Lancement");
    expect(lu.palette).toEqual({ fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" });
    expect(lu.charte.rayon).toEqual({ bouton: 999, carte: 12 });
    expect(lu.police.fichiers[0].chemin).toBe("polices/acme-400.woff2");
    expect(lu.logo).toBe("logo.png");
    expect(lu.logoFond).toBe("#222222");
    expect(lu.texteSource).toContain("Un film court");
    expect(lu.texteSource).toContain("100 clients");
    expect(Array.isArray(lu.images) && Array.isArray(lu.sections) && Array.isArray(lu.citations) && Array.isArray(lu.h2)).toBe(true);
    expect(existsSync(join(f2, "logo.png"))).toBe(true);
    expect(existsSync(join(f2, "polices/acme-400.woff2"))).toBe(true);
    expect(e.titre).toBe("Lancement");
    // La DA du film se valide avec le schéma du film.
    const film = Film.parse({
      da: { ...lu.palette, ...lu.charte, police: lu.police, logo: lu.logo, logoFond: lu.logoFond },
      scenes: [{ type: "accroche", lignes: ["Bonjour"], duree: 3 }, FIN],
    });
    expect(film.da.accent).toBe("#ff5b2e");
  });

  test("marque sans police : repli Figtree, sans logo : logo nul", () => {
    ecrireMarque("nue", { nom: "Nue", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" } }, racine);
    const f3 = join(tmp, "film-nue");
    const e = etudeDepuisMarque("nue", f3, racine);
    expect(e.police?.famille).toBe("Figtree");
    expect(e.logo).toBeNull();
    expect(existsSync(join(f3, e.police!.fichiers[0].chemin))).toBe(true);
  });

  test("nom de la marque tiré du titre : celui de l'adresse, sinon le plus court", () => {
    expect(nomCourt("MotionStudio : ton site, en film de lancement", "https://motionstudio.morain.fr")).toBe("MotionStudio");
    expect(nomCourt("L'annuaire des logiciels – SaaS Radar", "https://saasradar.fr")).toBe("SaaS Radar");
    expect(nomCourt("Menuiserie sur mesure à Laval | Atelier Dupré", "https://www.escaliers53.fr")).toBe("Atelier Dupré");
    expect(nomCourt("Café Crème - Torréfacteur à Nantes", "https://cafe-creme.fr/")).toBe("Café Crème");
    expect(nomCourt("Acme", "")).toBe("Acme");
    expect(nomCourt(undefined, "")).toBe("");
  });
  test("langue du film : le brief, sinon celle du site de la marque", () => {
    ecrireMarque("anglaise", { nom: "Workshop", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5500" }, langue: "en" }, racine);
    const film = () => mkdtempSync(join(tmpdir(), "marque-langue-"));
    expect(etudeDepuisMarque("anglaise", film(), racine).langue).toBe("en");
    expect(etudeDepuisMarque("anglaise", film(), racine, { brief: "Un film pour les clients de la région, avec les prix" }).langue).toBe("fr");
  });
  test("marque inconnue : erreur claire", () => {
    expect(() => lireMarque("zzz", racine)).toThrow(/zzz/);
  });
});

describe("faits comme sources", () => {
  const marque = marqueSchema.parse({
    nom: "Acme", ton: "Direct, sans jargon.", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" },
    faits: [
      { texte: "Plus de 1 200 clients en France", source: "https://acme.test/chiffres", date: "2026-11-02" },
      { texte: "« Le meilleur outil du marché »", source: "Alexis", date: "2026-12-01" },
    ],
  });
  const film = (scenes: unknown[]) => Film.parse({ da: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e", police: null, logo: null }, scenes: [...scenes, FIN] });

  test("sourcesDeMarque contient les textes des faits", () => {
    const s = sourcesDeMarque(marque);
    expect(s).toContain("1 200 clients");
    expect(sourcesDeMarque({ ...marque, faits: [] })).toBe("");
  });

  test("un chiffre d'un fait n'est plus signalé", () => {
    const f = film([{ type: "chiffre", valeur: "1 200", legende: "clients", duree: 3 }]);
    expect(chiffresNonSources(f, "brief").length).toBeGreaterThan(0);
    expect(chiffresNonSources(f, `brief ${sourcesDeMarque(marque)}`)).toEqual([]);
  });

  test("une citation d'un fait n'est plus signalée", () => {
    const f = film([{ type: "citation", texte: "Le meilleur outil du marché", auteur: "Client", duree: 3 }]);
    expect(citationsNonSources(f, "brief")).toHaveLength(1);
    expect(citationsNonSources(f, sourcesDeMarque(marque))).toEqual([]);
  });

  test("consigneDeMarque : ton et faits avec leur source", () => {
    const c = consigneDeMarque(marque);
    expect(c).toContain("Acme");
    expect(c).toContain("Direct, sans jargon.");
    expect(c).toContain("1 200 clients");
    expect(c).toContain("https://acme.test/chiffres");
    expect(c).toContain("Alexis");
  });

  test("consigneDeMarque sans ton ni faits : vide", () => {
    expect(consigneDeMarque(marqueSchema.parse({ nom: "X", charte: marque.charte }))).toBe("");
  });
});

describe("storyboard depuis une marque (intégration 5.1)", () => {
  test("le ton et les faits de la marque entrent dans le prompt ; un fait sert de source à un chiffre", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { ecrireMarque, etudeDepuisMarque } = await import("../src/marques/marque");
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const racine = mkdtempSync(join(tmpdir(), "ms-marques-"));
    ecrireMarque("atelier", { nom: "Atelier Bois", charte: { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", logoFond: null }, polices: [], ton: "Chaleureux et précis",
      faits: [{ texte: "Plus de 300 escaliers posés depuis 2004", source: "Alexis", date: "2026-12-07" }] }, racine);
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-marque-"));
    etudeDepuisMarque("atelier", dossier, racine, { titre: "Atelier Bois", brief: "Portes ouvertes" });
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ marque: "atelier", brief: "Portes ouvertes" }));
    const fin = { type: "fin", duree: 4, marque: "Atelier Bois", phrase: "Une phrase courte.", cta: "Venez nous voir" };
    const prompts: string[] = [];
    const f = await genererStoryboard(dossier, "", (p) => { prompts.push(p); return JSON.stringify({ scenes: [{ type: "chiffre", duree: 3, valeur: "300", legende: "escaliers posés" }, fin] }); },
      { reglages: {}, marques: racine }, async () => []);
    expect(prompts[0]).toContain("Chaleureux et précis");
    expect(prompts).toHaveLength(1);
    expect(f.da.accent).toBe("#b5532a");
  });
});
