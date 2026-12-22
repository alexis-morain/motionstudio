import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  consigneBibliotheque, garderScene, listerBibliotheque, lireEntree, meta, poserBibliotheque, schemaDesProps, validerEntree,
} from "../src/bibliotheque/bibliotheque";
import { film } from "../src/film/schema";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 4, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };
const CODE = `import { Fond, MotsMontants, useZone } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string; resultats: { nom: string }[] } }) {
  const z = useZone();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: z.left, top: z.top }}><MotsMontants texte={props.titre} debut={0.3} /></div></Fond>;
}
`;
const META = {
  resume: "Une barre de recherche, puis des résultats en cartes avec une catégorie",
  emplacements: [
    { chemin: "titre", type: "texte", max: 40 },
    { chemin: "resultats", type: "liste", min: 2, max: 4, elements: [{ chemin: "nom", type: "texte", max: 24 }] },
  ],
  duree: [4, 7],
  formats: ["16:9", "9:16"],
};

function racine() {
  const r = mkdtempSync(join(tmpdir(), "ms-biblio-"));
  mkdirSync(join(r, "recherche-resultats"), { recursive: true });
  writeFileSync(join(r, "recherche-resultats", "scene.tsx"), CODE);
  writeFileSync(join(r, "recherche-resultats", "meta.json"), JSON.stringify({ ...META, valide: true }));
  return r;
}

describe("métadonnées d'une entrée", () => {
  test("schéma : résumé neutre, emplacements typés, durées, formats", () => {
    expect(meta.parse(META).valide).toBe(false);
    expect(() => meta.parse({ ...META, duree: [8, 4] })).toThrow();
  });

  test("les props d'une entrée sont validées par un schéma construit depuis ses emplacements", () => {
    const s = schemaDesProps(meta.parse(META));
    expect(s.safeParse({ titre: "Trouvez le bon outil", resultats: [{ nom: "Indy" }, { nom: "Tiime" }] }).success).toBe(true);
    expect(s.safeParse({ titre: "x".repeat(41), resultats: [{ nom: "Indy" }, { nom: "Tiime" }] }).success).toBe(false);
    expect(s.safeParse({ titre: "Ok", resultats: [{ nom: "Indy" }] }).success).toBe(false);
    expect(s.safeParse({ titre: "Ok" }).success).toBe(false);
  });
});

describe("bibliothèque", () => {
  test("liste les entrées validées seulement (sauf demande)", () => {
    const r = racine();
    mkdirSync(join(r, "brouillon"));
    writeFileSync(join(r, "brouillon", "scene.tsx"), CODE);
    writeFileSync(join(r, "brouillon", "meta.json"), JSON.stringify(META));
    expect(listerBibliotheque(r).map((e) => e.slug)).toEqual(["recherche-resultats"]);
    expect(listerBibliotheque(r, { toutes: true }).map((e) => e.slug)).toEqual(["brouillon", "recherche-resultats"]);
    validerEntree("brouillon", r);
    expect(lireEntree("brouillon", r).meta.valide).toBe(true);
  });

  test("la consigne du storyboard présente chaque entrée et ses emplacements", () => {
    const c = consigneBibliotheque(listerBibliotheque(racine()));
    expect(c).toContain("recherche-resultats");
    expect(c).toContain("barre de recherche");
    expect(c).toContain("titre");
    expect(consigneBibliotheque([])).toBe("");
  });

  test("garder une scène libre : code copié, méta écrite par Claude, à valider", async () => {
    const r = mkdtempSync(join(tmpdir(), "ms-biblio-"));
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    mkdirSync(join(dossier, "libres"));
    writeFileSync(join(dossier, "libres", "02-recherche.tsx"), CODE);
    const f = film.parse({ da, scenes: [{ type: "accroche", duree: 3, lignes: ["Bonjour"] }, { type: "libre", duree: 5, intention: "Recherche de facturation chez SaaS Radar", fichier: "libres/02-recherche.tsx", props: { titre: "Trouvez", resultats: [{ nom: "Indy" }, { nom: "Tiime" }] } }, fin] });
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(f));
    const prompts: string[] = [];
    const slug = await garderScene(dossier, 2, { racine: r, appel: (p) => { prompts.push(p); return "```json\n" + JSON.stringify(META) + "\n```"; } });
    expect(slug).toBe("recherche-facturation-saas");
    expect(prompts[0]).toContain("export default");
    expect(readFileSync(join(r, slug, "scene.tsx"), "utf8")).toBe(CODE);
    expect(lireEntree(slug, r).meta.valide).toBe(false);
  });

  test("une méta dont les emplacements ne valident pas les props d'origine est refusée", async () => {
    const r = mkdtempSync(join(tmpdir(), "ms-biblio-"));
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    mkdirSync(join(dossier, "libres"));
    writeFileSync(join(dossier, "libres", "01-x.tsx"), CODE);
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Une scène de recherche", fichier: "libres/01-x.tsx", props: { titre: "T" } }, fin] })));
    let n = 0;
    await expect(garderScene(dossier, 1, { racine: r, appel: () => { n++; return JSON.stringify(META); } })).rejects.toThrow(/resultats/);
    expect(n).toBe(3);
  });
});

describe("storyboard : réemploi d'une entrée", () => {
  test("une scène libre qui désigne une entrée reçoit son code sans écriture ; props contrôlées", () => {
    const r = racine();
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    const f = film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Recherche de facturation", bibliotheque: "recherche-resultats", props: { titre: "Trouvez", resultats: [{ nom: "A" }, { nom: "B" }] } }, fin] });
    const g = poserBibliotheque(dossier, f, r);
    expect(g.scenes[0]).toMatchObject({ fichier: "libres/01-recherche-resultats.tsx" });
    expect(existsSync(join(dossier, "libres", "01-recherche-resultats.tsx"))).toBe(true);
    const mauvais = film.parse({ da, scenes: [{ ...f.scenes[0], props: { titre: "Trouvez" } }, fin] });
    expect(() => poserBibliotheque(dossier, mauvais, r)).toThrow(/scène 1[^]*recherche-resultats[^]*resultats/);
    const inconnu = film.parse({ da, scenes: [{ ...f.scenes[0], bibliotheque: "absente" }, fin] });
    expect(() => poserBibliotheque(dossier, inconnu, r)).toThrow(/absente/);
  });

  test("la durée est ramenée dans les bornes de l'entrée", () => {
    const r = racine();
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    const f = film.parse({ da, scenes: [{ type: "libre", duree: 12, intention: "Recherche de facturation", bibliotheque: "recherche-resultats", props: { titre: "T", resultats: [{ nom: "A" }, { nom: "B" }] } }, fin] });
    expect(poserBibliotheque(dossier, f, r).scenes[0].duree).toBe(7);
  });
});

describe("storyboard avec la bibliothèque", () => {
  test("le storyboard voit les entrées validées ; une entrée choisie n'est pas réécrite", async () => {
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const r = racine();
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const prompts: string[] = [];
    const reponse = JSON.stringify({ scenes: [{ type: "libre", duree: 5, intention: "Recherche d'un outil", bibliotheque: "recherche-resultats",
      props: { titre: "Trouvez le bon outil", resultats: [{ nom: "Exemple" }, { nom: "Exemple Pro" }] } }, fin] });
    let ecrites = 0;
    const f = await genererStoryboard(dossier, "", (p) => { prompts.push(p); return reponse; }, { reglages: {}, bibliotheque: r }, async () => [],
      async (_d, g) => { ecrites += g.scenes.filter((s) => s.type === "libre" && !s.fichier).length; return g; });
    expect(prompts[0]).toContain("recherche-resultats");
    expect(ecrites).toBe(0);
    expect(f.scenes[0]).toMatchObject({ fichier: "libres/01-recherche-resultats.tsx", props: { titre: "Trouvez le bon outil" } });
  });
});

// Premier usage, défaut 7 : deux cartes « Outil testé » avec l'avatar « OT ». Un emplacement marqué « source » doit être
// rempli par un texte réel des sources, sans doublon ; sinon le storyboard est renvoyé.
describe("emplacements à remplir depuis les sources", () => {
  const META_SOURCE = { ...META, emplacements: [
    { chemin: "titre", type: "texte", max: 40, description: "phrase d'appel" },
    { chemin: "resultats", type: "liste", min: 2, max: 4, elements: [{ chemin: "nom", type: "texte", max: 24, source: true, description: "nom réel d'un outil" }] },
  ] };
  function racineSource() {
    const r = mkdtempSync(join(tmpdir(), "ms-biblio-"));
    mkdirSync(join(r, "recherche-resultats"), { recursive: true });
    writeFileSync(join(r, "recherche-resultats", "scene.tsx"), CODE);
    writeFileSync(join(r, "recherche-resultats", "meta.json"), JSON.stringify({ ...META_SOURCE, valide: true }));
    return r;
  }
  const scene = (noms: string[]) => film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Recherche d’un outil par besoin", bibliotheque: "recherche-resultats", props: { titre: "Trouvez", resultats: noms.map((nom) => ({ nom })) } }, fin] });

  test("un nom absent des sources ou répété est refusé, en clair", async () => {
    const { emplacementsNonSources } = await import("../src/bibliotheque/bibliotheque");
    const sources = "Comparez Pennylane, Qonto et Notion. Avis indépendants.";
    expect(emplacementsNonSources(scene(["Pennylane", "Qonto"]), sources, racineSource())).toEqual([]);
    expect(emplacementsNonSources(scene(["pennylane", "Notion"]), sources, racineSource())).toEqual([]);
    const refus = emplacementsNonSources(scene(["Outil testé", "Outil testé"]), sources, racineSource());
    expect(refus.join(" ")).toContain("« Outil testé »");
    expect(refus.join(" ")).toMatch(/répét|deux fois/);
  });

  test("le storyboard voit la description des emplacements et la consigne de ne pas choisir l'entrée sans textes réels", () => {
    const c = consigneBibliotheque([{ slug: "recherche-resultats", meta: meta.parse(META_SOURCE) }]);
    expect(c).toContain("nom réel d'un outil");
    expect(c).toMatch(/tel qu'il figure dans les sources/);
    expect(c).toMatch(/ne choisis pas cette entrée/);
  });

  test("genererStoryboard renvoie un storyboard aux noms inventés", async () => {
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const r = racineSource();
    const dossier = mkdtempSync(join(tmpdir(), "ms-film-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Exemple compare Pennylane et Qonto.", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const reponse = (noms: string[]) => JSON.stringify({ scenes: [{ type: "libre", duree: 5, intention: "Recherche d’un outil par besoin", bibliotheque: "recherche-resultats", props: { titre: "Trouvez", resultats: noms.map((nom) => ({ nom })) } }, fin] });
    const prompts: string[] = [];
    await genererStoryboard(dossier, "", (p) => { prompts.push(p); return prompts.length === 1 ? reponse(["Outil testé", "Outil testé"]) : reponse(["Pennylane", "Qonto"]); },
      { reglages: {}, bibliotheque: r }, async () => [], async (_d, g) => g);
    expect(prompts.length).toBe(2);
    expect(prompts[1]).toContain("Outil testé");
  });

  test("l'entrée recherche-resultats livrée marque le nom des résultats comme à sourcer", () => {
    const e = lireEntree("recherche-resultats");
    const resultats = e.meta.emplacements.find((x) => x.chemin === "resultats")!;
    expect(resultats.elements!.find((x) => x.chemin === "nom")!.source).toBe(true);
  });
});
