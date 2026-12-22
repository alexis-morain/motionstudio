// Suite du premier usage, défaut 4 : quand la durée vient du nombre de scènes (voix déjà courtes, test-voix-court :
// 32,8 → 32,2 s pour 25 visées), raccourcir les voix ne sert à rien. `ms voix` propose alors le retrait ou la fusion
// d'une scène, et l'applique avec --ajuster-scenes.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film, type Film } from "../src/film/schema";
import { voixARaccourcir } from "../src/voix/raccourcir";
import { ajusterStructure, controlerFusion, nombresDuTexte, propositionStructure } from "../src/voix/structure";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const VOIX = { moteur: "mac", voix: "Thomas" };

// Les sept scènes de films/test-voix-court (types, durées, voix).
const COURT: [string, number, string, number][] = [
  ["ouverture", 3.7, "SaaS Radar, l'annuaire des logiciels testés.", 3.1],
  ["accroche", 4.5, "Choisir un logiciel, c'est croire des avis invérifiables.", 3.85],
  ["site", 6.1, "On cherche par besoin, on filtre par catégorie, et le sponsoring est toujours signalé.", 5.44],
  ["graphique", 4.6, "Marketing et productivité dépassent chacune cent cinquante outils.", 3.79],
  ["appareils", 4.5, "Le site s'ouvre aussi bien sur ordinateur que sur téléphone.", 3.57],
  ["points", 5, "Les analyses sont indépendantes, la méthode est publique.", 3.56],
  ["fin", 5.8, "SaaS Radar. Explorez les outils sur saasradar.fr.", 3.94],
];
const CHAMPS: Record<string, object> = {
  ouverture: { nom: "SaaS Radar" }, accroche: { lignes: ["Des avis invérifiables"] }, site: { capture: "captures/desktop.png", titre: "Chercher par besoin", defilement: 0.3 },
  graphique: { titre: "Outils par catégorie", forme: "barres", series: [{ etiquette: "Marketing", valeur: 154 }, { etiquette: "Productivité", valeur: 155 }] },
  appareils: { titre: "Ordinateur et téléphone", desktop: "captures/desktop.png", mobile: "captures/mobile.png" },
  points: { titre: "Une méthode publique", points: [{ titre: "Analyses indépendantes", detail: "Aucun outil ne paie son avis." }] },
  fin: { marque: "SaaS Radar", phrase: "Les logiciels testés.", cta: "saasradar.fr" },
};

function filmCourt(): Film {
  return film.parse({ da: DA, voixOff: VOIX, scenes: COURT.map(([type, duree, texte, d], i) => ({ type, duree, ...CHAMPS[type], voix: { texte, fichier: `voix/${i}.wav`, duree: d } })) });
}

describe("durée qui vient du nombre de scènes", () => {
  test("dans la fourchette (ou moins de 10 % au-dessus) : aucune proposition", () => {
    expect(propositionStructure(filmCourt(), 30, [23, 28])).toBeNull();
  });

  test("test-voix-court (32,2 s pour 23 à 28) : une scène du milieu retirée, sa voix fondue dans une voisine", () => {
    const p = propositionStructure(filmCourt(), 32.2, [23, 28])!;
    expect(p.operations.length).toBe(1);
    const [op] = p.operations;
    expect(op.retirer).toBe(4); // appareils : la plus accessoire
    expect(op.vers).toBe(3);
    expect(op.motsVises).toBeGreaterThan(8);
    expect(p.estimee).toBeLessThanOrEqual(28 * 1.1);
  });

  test("jamais l'ouverture, la fin ni une face caméra ; trois scènes au moins", () => {
    const f = filmCourt();
    const p = propositionStructure(f, 60, [10, 12])!;
    const retirees = p.operations.map((o) => f.scenes[o.retirer].type);
    expect(retirees).not.toContain("ouverture");
    expect(retirees).not.toContain("fin");
    expect(f.scenes.length - p.operations.length).toBeGreaterThanOrEqual(3);
  });

  test("voix déjà courtes : la passe sur les voix est sautée (aucun appel), la durée vient des scènes", async () => {
    const { raccourcirVoix } = await import("../src/voix/raccourcir");
    const dossier = mkdtempSync(join(tmpdir(), "ms-structure-"));
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(filmCourt()));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 25 }));
    const journal: string[] = [];
    const r = await raccourcirVoix(dossier, { reelle: 32.2, appel: () => { throw new Error("pas d'appel"); }, journal: (m) => journal.push(m) });
    expect(r).toBeNull();
    expect(journal.join("\n")).toMatch(/déjà courtes/);
  });

  test("une voix déjà courte (8 mots ou moins) n'est plus raccourcie", () => {
    const f = filmCourt();
    const choix = voixARaccourcir(f, 32.8, [23, 28]);
    for (const c of choix) { expect(c.motsVises).toBeGreaterThanOrEqual(8); expect(c.mots).toBeGreaterThan(8); }
    expect(choix.map((c) => c.index)).not.toContain(0); // « SaaS Radar, l'annuaire des logiciels testés. » : 6 mots
  });
});

describe("ms voix : proposer puis appliquer", () => {
  function dossierCourt() {
    const dossier = mkdtempSync(join(tmpdir(), "ms-structure-"));
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(filmCourt()));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 25, voixOff: VOIX }));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "154 outils marketing, 155 productivité" }));
    return dossier;
  }
  const synthese = async (d: string) => {
    const g = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    return film.parse({ ...g, scenes: g.scenes.map((s: Film["scenes"][number]) => ({ ...s, voix: { ...s.voix, duree: s.voix!.texte.split(" ").length / 2.63 } })) });
  };
  // La voix fondue parle de ce que montre le graphique, garde son chiffre, et laisse le téléphone, que l'image ne montre plus.
  const FUSION = "Marketing et productivité dépassent chacune cent cinquante outils, classés par catégorie.";

  test("sans le drapeau : la proposition est dite, rien n'est écrit ni demandé", async () => {
    const dossier = dossierCourt();
    const journal: string[] = [];
    const avant = readFileSync(join(dossier, "storyboard.json"), "utf8");
    const r = await ajusterStructure(dossier, { reelle: 32.2, appel: () => { throw new Error("pas d'appel"); }, journal: (m) => journal.push(m) });
    expect(r!.applique).toBe(false);
    expect(readFileSync(join(dossier, "storyboard.json"), "utf8")).toBe(avant);
    expect(journal.join("\n")).toMatch(/scène 5 \(appareils/);
    expect(journal.join("\n")).toContain("--ajuster-scenes");
  });

  test("avec le drapeau : fusion par la route retouche (voix seulement), scène retirée, nouvelle synthèse", async () => {
    const dossier = dossierCourt();
    const prompts: string[] = [];
    const appel = (p: string) => { prompts.push(p); return JSON.stringify({ type: "graphique", titre: "Autre titre à ne pas garder", voix: { texte: FUSION } }); };
    const r = await ajusterStructure(dossier, { reelle: 32.2, appliquer: true, appel, synthese, journal: () => {} });
    expect(prompts.length).toBe(1);
    expect(prompts[0]).toContain("Le site s'ouvre aussi bien sur ordinateur que sur téléphone.");
    expect(prompts[0]).toMatch(/\d+ mots au plus/);
    expect(prompts[0]).toMatch(/nombres[^.]*comme/);
    // La consigne décrit la scène qui reçoit la voix : type, textes, ce qu'elle montre ; et ce que montrait la retirée.
    expect(prompts[0]).toContain("un graphique");
    expect(prompts[0]).toContain("Outils par catégorie");
    expect(prompts[0]).toContain("Marketing 154");
    expect(prompts[0]).toMatch(/ordinateur et un téléphone/);
    expect(prompts[0]).toContain("cent cinquante"); // chiffre à garder
    const g = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(g.scenes.map((s: { type: string }) => s.type)).toEqual(["ouverture", "accroche", "site", "graphique", "points", "fin"]);
    expect(g.scenes[3].voix.texte).toBe(FUSION);
    expect(g.scenes[3].titre).toBe("Outils par catégorie");
    expect(r!.applique).toBe(true);
    expect(r!.apres).toBeLessThan(32.2);
  });

  test("fusion refusée (trop longue, chiffre inventé) : la scène est retirée seule, sa voix perdue est dite", async () => {
    const dossier = dossierCourt();
    const journal: string[] = [];
    const appel = () => JSON.stringify({ voix: { texte: "Plus de 900 outils testés, et un site qui s'ouvre partout." } });
    const r = await ajusterStructure(dossier, { reelle: 32.2, appliquer: true, appel, synthese, journal: (m) => journal.push(m) });
    const g = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(g.scenes.length).toBe(6);
    expect(g.scenes[3].voix.texte).toBe(COURT[3][2]);
    expect(journal.join("\n")).toMatch(/retirée sans fusion/);
    expect(journal.join("\n")).toMatch(/second essai/);
    expect(journal.join("\n")).toContain("900 outils"); // le texte refusé est montré
    expect(r!.applique).toBe(true);
  });
});

describe("voix fondue : réécrite pour la scène qui la reçoit (test-voix-structure-2 : « sur téléphone » sous un graphique)", () => {
  function dossierCourt() {
    const dossier = mkdtempSync(join(tmpdir(), "ms-fusion-"));
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(filmCourt()));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 25, voixOff: VOIX }));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "154 outils marketing, 155 productivité" }));
    return dossier;
  }
  const synthese = async (d: string) => {
    const g = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    return film.parse({ ...g, scenes: g.scenes.map((s: Film["scenes"][number]) => ({ ...s, voix: { ...s.voix, duree: s.voix!.texte.split(" ").length / 2.63 } })) });
  };
  const BONNE = "Marketing et productivité dépassent chacune cent cinquante outils, classés par catégorie.";

  test("nombres d'un texte, en chiffres ou en lettres", () => {
    expect(nombresDuTexte("Marketing et productivité dépassent chacune cent cinquante outils.")).toEqual([150]);
    expect(nombresDuTexte("quatre-vingt-dix outils, 1 200 avis et deux mille tests")).toEqual([90, 1200, 2000]);
    expect(nombresDuTexte("vingt et un, soixante-dix, trois cents, cent")).toEqual([21, 70, 300, 100]);
    expect(nombresDuTexte("Un site, une méthode.")).toEqual([]); // « un » article : pas un chiffre
    expect(nombresDuTexte("Deux semaines.")).toEqual([2]);
  });

  test("contrôle : mot de la scène retirée que l'image ne montre pas, chiffre perdu, chiffre inventé en lettres", () => {
    const f = filmCourt();
    const o = { recoit: f.scenes[3], retiree: f.scenes[4], motsVises: 15, sources: "154 outils marketing, 155 productivité", film: f };
    expect(controlerFusion(BONNE, o)).toBe("");
    expect(controlerFusion("Marketing et productivité dépassent chacune cent cinquante outils. Le site s'ouvre aussi sur téléphone.", o)).toMatch(/téléphone/);
    expect(controlerFusion("Des outils classés par catégorie, lisibles partout.", o)).toMatch(/cent cinquante|150/);
    expect(controlerFusion("Marketing et productivité dépassent chacune neuf cents outils.", o)).toMatch(/900/);
    expect(controlerFusion("", o)).toBe("réponse sans voix");
  });

  test("voix qui parle de ce que l'image ne montre plus : refusée, second essai avec la raison, puis acceptée", async () => {
    const dossier = dossierCourt();
    const prompts: string[] = [];
    const reponses = ["Marketing et productivité dépassent chacune cent cinquante outils. Le site s'ouvre aussi sur téléphone.", BONNE];
    const appel = (p: string) => { prompts.push(p); return JSON.stringify({ voix: { texte: reponses[prompts.length - 1] } }); };
    const journal: string[] = [];
    await ajusterStructure(dossier, { reelle: 32.2, appliquer: true, appel, synthese, journal: (m) => journal.push(m) });
    expect(prompts.length).toBe(2);
    expect(prompts[1]).toMatch(/refusée[\s\S]*téléphone/);
    const g = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(g.scenes[3].type).toBe("graphique");
    expect(g.scenes[3].voix.texte).toBe(BONNE);
  });

  test("deux refus : scène retirée seule, la scène qui reste garde sa voix d'origine", async () => {
    const dossier = dossierCourt();
    let n = 0;
    const appel = () => { n++; return JSON.stringify({ voix: { texte: "Des outils classés par catégorie, lisibles partout." } }); };
    const journal: string[] = [];
    await ajusterStructure(dossier, { reelle: 32.2, appliquer: true, appel, synthese, journal: (m) => journal.push(m) });
    expect(n).toBe(2);
    const g = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(g.scenes.map((s: { type: string }) => s.type)).not.toContain("appareils");
    expect(g.scenes[3].voix.texte).toBe(COURT[3][2]);
    expect(journal.join("\n")).toMatch(/retirée sans fusion/);
  });
});
