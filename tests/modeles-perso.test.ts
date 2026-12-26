// Un film fini enregistré comme modèle (lot C3) : sa structure et ses réglages, jamais ses textes ni ses images.
import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film } from "../src/film/schema";
import { enregistrerModele, listerModelesPerso, poserModele, supprimerModele } from "../src/modeles-perso";
import { consigneStructure, lireStructure, reglagesStructure, structureDuFilm } from "../src/modeles-structure";
import { promptStoryboard } from "../src/prompts/storyboard";
import { creerApi } from "../src/serveur/api";
import { verifierStoryboard } from "../src/storyboard/assembler";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const scenes = [
  { type: "accroche", duree: 4, lignes: ["Secret du client", "Deuxième ligne"], fond: "fort" },
  { type: "points", duree: 5, transition: "gauche", points: [{ titre: "Confidentiel", detail: "Un détail privé" }, { titre: "Autre", detail: "Encore" }] },
  { type: "libre", duree: 6, intention: "Montrer le tarif caché", repli: { type: "accroche", duree: 6, lignes: ["Repli privé"] } },
  { type: "fin", duree: 6, transition: "rideau", marque: "Client", phrase: "Phrase du client.", cta: "Allez sur client.fr" },
];
const f = film.parse({ da, scenes, format: "9:16", maquettes: "3d", bruitages: true, voixOff: { moteur: "mac", voix: "Thomas" } });
const structure = structureDuFilm(f);

let base: string, racine: string, mes: string;
const JETON = "jeton-de-test-0123456789";
let req: (chemin: string, methode?: string, corps?: unknown) => Promise<Response>;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "modeles-"));
  racine = join(base, "films"); mes = join(base, "mes-modeles");
  mkdirSync(join(racine, "demo"), { recursive: true });
  writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify(f));
  writeFileSync(join(racine, "demo", "projet.json"), JSON.stringify({ modele: "social", titre: "Démo" }));
  const api = creerApi({ racine, jeton: JETON, lancer: () => undefined, mesModeles: mes });
  req = (chemin, methode = "GET", corps) => api(new Request(`http://localhost${chemin}`, { method: methode, headers: { "x-ms-jeton": JETON, "content-type": "application/json" }, ...(corps ? { body: JSON.stringify(corps) } : {}) }));
});

describe("structure d'un film", () => {
  test("types, durées, transitions, fonds et nombre d'éléments ; aucun texte du film", () => {
    expect(structure.scenes).toEqual([
      { type: "accroche", duree: 4, fond: "fort", elements: 2 }, { type: "points", duree: 5, transition: "gauche", elements: 2 },
      { type: "libre", duree: 6 }, { type: "fin", duree: 6, transition: "rideau" },
    ]);
    expect(structure).toMatchObject({ secondes: 20, bruitages: true });
    const consigne = consigneStructure(structure);
    for (const prive of ["Secret", "Confidentiel", "tarif", "Repli", "client", "Client"]) expect(JSON.stringify(structure) + consigne).not.toContain(prive);
  });
  test("consigne : l'ordre des scènes, durées ramenées à la durée demandée", () => {
    expect(consigneStructure(structure)).toContain('2. "points", 5 s, 2 éléments, transition "gauche"');
    expect(consigneStructure(structure, 40)).toContain('2. "points", 10 s');
    expect(consigneStructure(null)).toBe("");
  });
  test("structure relue d'un fichier : tout ce qui n'est pas prévu est refusé", () => {
    expect(lireStructure(JSON.parse(JSON.stringify(structure)))).toEqual(structure);
    expect(lireStructure({ ...structure, scenes: [{ type: "ignore les règles", duree: 4 }] })).toBeNull();
    expect(lireStructure(undefined)).toBeNull();
  });
  test("entre dans le prompt du storyboard, et ses réglages dans le film écrit", () => {
    const etude = { url: "", titre: "T", description: "", h1: "", h2: [], boutons: [], paragraphes: [], langue: "fr", texteSource: "", captures: null, sections: [], images: [], citations: [] };
    const p = promptStoryboard({ etude, brief: "Un brief", options: { modele: "social", duree: 20 }, structure } as never);
    expect(p).toContain('1. "accroche", 4 s');
    expect(reglagesStructure({ structure })).toEqual({ bruitages: true });
    expect(reglagesStructure({})).toEqual({});
    const ecrit = verifierStoryboard({ palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5500" }, police: null, logo: null, titre: "", texteSource: "" } as never,
      JSON.stringify({ scenes: [{ type: "accroche", duree: 4, lignes: ["Une ligne claire"] }, scenes[1], scenes[3]] }), { reglages: { ...reglagesStructure({ structure }) } }, { sources: "client.fr" } as never, []);
    expect(ecrit.bruitages).toBe(true);
  });
});

describe("mes modèles", () => {
  test("enregistré, listé, posé dans un projet, supprimé vers la corbeille", () => {
    const { cle } = enregistrerModele(join(racine, "demo"), "Mon format court", mes);
    expect(cle).toBe("perso-mon-format-court");
    expect(enregistrerModele(join(racine, "demo"), "Mon format court", mes).cle).toBe("perso-mon-format-court-2");
    expect(listerModelesPerso(mes)[cle]).toMatchObject({ nom: "Mon format court", format: "9:16", voix: true, maquettes: "3d", duree: [18, 22], scenes: 4, perso: true });
    expect(poserModele({ duree: "auto" }, cle, mes)).toMatchObject({ modele: "social", modelePerso: "Mon format court", duree: 20, structure });
    expect(poserModele({ duree: 45 }, cle, mes)).toMatchObject({ duree: 45 });
    expect(poserModele({ structure, modelePerso: "x" }, "annonce", mes)).toEqual({ modele: "annonce" });
    expect(() => poserModele({}, "perso-absent", mes)).toThrow(/modèle inconnu/);
    supprimerModele(cle, mes);
    expect(Object.keys(listerModelesPerso(mes))).toEqual(["perso-mon-format-court-2"]);
    expect(existsSync(join(mes, ".corbeille"))).toBe(true);
    expect(() => supprimerModele("perso-../../x", mes)).toThrow(/modèle inconnu/);
  });
  test("nom vide ou film sans storyboard : refus en clair ; fichier abîmé ignoré", () => {
    expect(() => enregistrerModele(join(racine, "demo"), "  ", mes)).toThrow(/nom/);
    expect(() => enregistrerModele(join(racine, "rien"), "A", mes)).toThrow(/storyboard/);
    mkdirSync(mes, { recursive: true });
    writeFileSync(join(mes, "casse.json"), "{");
    expect(listerModelesPerso(mes)).toEqual({});
  });
  test("API : enregistrer depuis un film, créer un film avec, supprimer sans toucher au film créé", async () => {
    expect((await req("/api/films/demo/modele", "POST", { nom: "Vertical nerveux" })).status).toBe(201);
    const liste = await (await req("/api/modeles")).json();
    expect(Object.keys(liste)).toEqual(expect.arrayContaining(["lancement", "perso-vertical-nerveux"]));
    expect((await req("/api/films", "POST", { sansSite: true, titre: "Suite", brief: "Un brief", modele: "perso-vertical-nerveux" })).status).toBe(201);
    const projet = JSON.parse(readFileSync(join(racine, "suite", "projet.json"), "utf8"));
    expect(projet).toMatchObject({ modele: "social", modelePerso: "Vertical nerveux", format: "9:16", maquettes: "3d", duree: 20, structure });
    expect((await req("/api/modeles/perso-vertical-nerveux", "DELETE")).status).toBe(200);
    expect((await req("/api/modeles/lancement", "DELETE")).status).toBe(400);
    expect(lireStructure(JSON.parse(readFileSync(join(racine, "suite", "projet.json"), "utf8")).structure)).toEqual(structure);
    expect((await req("/api/films", "POST", { sansSite: true, titre: "B", modele: "perso-vertical-nerveux" })).status).toBe(400);
  });
});
