// Finitions web, contrôle de mise en page dans le studio web : partie pure (lecture sûre des mesures venues du cadre,
// défauts d'aperçu, empreinte), protocole du cadre isolé, détail du projet et boucle du storyboard sur un stockage mémoire.
import { describe, expect, test } from "bun:test";
import { defautsDApercu, empreinteFilmWeb, empreinteTexte, lireDefaut, lireLigneLint, lireLignesLint, messagesLint, rassemblerMesures } from "../src/film/lint-commun";
import { lireDuRendu, lireVersRendu, tirerJeton } from "../src/web/protocole-rendu";

describe("lint, partie pure", () => {
  test("défaut : champs connus gardés, inconnus retirés, règle inconnue refusée", () => {
    expect(lireDefaut({ regle: "hors-cadre", texte: "Trop long", cote: "droite", depassement: 40.4, html: "<b>" })).toEqual({ regle: "hors-cadre", texte: "Trop long", cote: "droite", depassement: 40 });
    expect(lireDefaut({ regle: "hors-cadre", texte: "x", cote: "dehors", depassement: 1 })).toBeNull();
    expect(lireDefaut({ regle: "inconnue", texte: "x" })).toBeNull();
    expect(lireDefaut({ regle: "mot-coupe", texte: "x".repeat(5000), mot: "y" })!.texte.length).toBe(300);
    expect(lireDefaut({ regle: "chevauchement", texte: "a", autre: "b" })).toEqual({ regle: "chevauchement", texte: "a", autre: "b" });
    expect(lireDefaut(null)).toBeNull();
  });

  test("ligne de la sonde : image entière, 40 défauts au plus", () => {
    const d = { regle: "coupe", texte: "a", cote: "bas", depassement: 3 };
    expect(lireLigneLint({ image: 12, defauts: Array(60).fill(d) })!.defauts.length).toBe(40);
    expect(lireLigneLint({ image: "12", defauts: [] })).toBeNull();
    expect(lireLigneLint({ image: 3, erreur: "racine du film introuvable" })).toEqual({ image: 3, defauts: [], erreur: "racine du film introuvable" });
    expect(lireLignesLint(["autre chose", 'MS_LINT:{"image":5,"defauts":[]}', "MS_LINT:{tronqué"])).toEqual([{ image: 5, defauts: [] }]);
  });

  test("mesures rassemblées par scène, messages en clair", () => {
    const r = rassemblerMesures([{ image: 140, defauts: [{ regle: "coupe", texte: "Légende", cote: "bas", depassement: 9 }] }], [[45], [140]]);
    expect(r[0].erreur).toBe("image non contrôlée");
    expect(messagesLint(r)).toEqual(["scène 2 : le texte « Légende » est coupé en bas par son cadre (9 px), raccourcis-le"]);
  });

  test("aperçu d'une scène libre : instant et format dans le message", () => {
    const r = defautsDApercu([{ image: 30, defauts: [{ regle: "hors-cadre", texte: "Titre", cote: "droite", depassement: 12 }] }, { image: 90, defauts: [], erreur: "x" }], [10, 30, 90], [0.2, 0.6, 0.95], "9:16");
    expect(r.defauts).toEqual(["le texte « Titre » sort du cadre à droite (12 px), raccourcis-le (à 60 % de la scène, en 9:16)"]);
    expect(r.erreurs).toEqual(["contrôle de mise en page impossible : x"]);
  });

  test("empreinte : stable, change avec le film", () => {
    expect(empreinteTexte("abc")).toBe(empreinteTexte("abc"));
    expect(empreinteTexte("abc")).not.toBe(empreinteTexte("abd"));
    expect(empreinteFilmWeb({ a: 1 })).toMatch(/^[0-9a-z]+$/);
  });
});

describe("protocole du cadre : contrôle de mise en page", () => {
  test("demande de contrôle validée ; réponse réduite", () => {
    const j = tirerJeton();
    const ok = { ms: "controle", demande: { jeton: j, textes: { "storyboard.json": "{}" }, fichiers: { "a.png": new ArrayBuffer(2) }, filigrane: true } };
    expect(lireVersRendu(ok)).toEqual(ok as never);
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, jeton: "x" } })).toBeNull();
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, fichiers: { a: "texte" } } })).toBeNull();
    const m = lireDuRendu({ ms: "controle", jeton: j, mesures: [{ image: 3, defauts: [{ regle: "coupe", texte: "a", cote: "bas", depassement: 2, x: 1 }] }, { image: "non" }], erreurs: ["e"] });
    expect(m).toEqual({ ms: "controle", jeton: j, mesures: [{ image: 3, defauts: [{ regle: "coupe", texte: "a", cote: "bas", depassement: 2 }] }], erreurs: ["e"], ignorees: 0 });
    expect(lireDuRendu({ ms: "controle", jeton: j, mesures: "x", erreurs: [] })).toBeNull();
  });

  test("images et rendu fini portent les mesures de la sonde", () => {
    const j = tirerJeton();
    const lint = [{ image: 4, defauts: [{ regle: "mot-coupe", texte: "a b", mot: "b" }] }];
    expect((lireDuRendu({ ms: "images", jeton: j, images: [], erreurs: [], lint }) as { lint: unknown }).lint).toEqual(lint);
    expect((lireDuRendu({ ms: "images", jeton: j, images: [], erreurs: [] }) as { lint: unknown }).lint).toEqual([]);
    expect((lireDuRendu({ ms: "fini", jeton: j, video: new ArrayBuffer(3), secondes: { rendu: 1, son: 0 }, lint }) as { lint: unknown }).lint).toEqual(lint);
  });
});

describe("studio web : contrôle dans la boucle du storyboard", async () => {
  const { creerClaudeCle } = await import("../src/claude/cle-commun");
  const { stockageMemoire, lireJson } = await import("../src/stockage/stockage");
  const { creerProjetSansSite, imagesDuProjet, storyboardProjet, retoucheProjet } = await import("../src/web/claude-projet");
  const { messageFactice } = await import("../service/scripts/reponses-films");
  const { detailProjet } = await import("../src/stockage/projets");
  const { MODELES } = await import("../src/modeles");
  type Lint = import("../src/film/lint-commun").LintScene;
  const CLE = "sk-ant-api03-" + "k".repeat(95);
  const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
  const prompts: string[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body));
    const prompt = corps.messages[0].content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("\n");
    prompts.push(prompt);
    return Response.json(messageFactice(corps.model, prompt));
  }) as unknown as typeof fetch;
  const apercu = async (_n: string, _f: unknown, _i: number, formats: string[]) => ({ images: [0.2, 0.6, 0.95].map((part) => ({ format: formats[0] as "16:9", part, png: new Blob([PNG]) })), erreurs: [] });
  const deborde: Lint = { scene: 1, image: 60, defauts: [{ regle: "hors-cadre", texte: "Un titre bien trop long", cote: "droite", depassement: 120 }] };
  const propre = (n: number): Lint[] => Array.from({ length: n }, (_, k) => ({ scene: k + 1, image: 10 * k, defauts: [] }));

  async function projet() {
    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, { titre: "Atelier Dubois", brief: "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi." }, new Blob([new Uint8Array([1])]), MODELES);
    const claude = creerClaudeCle({ cle: async () => CLE, navigateur: true, fetch: f, images: imagesDuProjet(s, () => nom) });
    return { s, nom, claude };
  }

  test("un storyboard qui déborde est refusé, renvoyé à Claude, puis accepté ; lint.json à jour dans le détail", async () => {
    const { s, nom, claude } = await projet();
    const vus: number[] = [];
    let appels = 0;
    const controle = async (_n: string, film: { scenes: unknown[] }) => { vus.push(film.scenes.length); appels += 1; return appels === 1 ? [deborde, ...propre(film.scenes.length).slice(1)] : propre(film.scenes.length); };
    const journal: string[] = [];
    prompts.length = 0;
    await storyboardProjet({ s, nom, claude, apercu, controle, journal: (l) => journal.push(l) });
    expect(appels).toBe(2);
    expect(journal.some((l) => /essai 1\/3 refusé : mise en page : scène 1 : le texte « Un titre bien trop long » sort du cadre à droite/.test(l))).toBe(true);
    // Le second appel du storyboard porte le refus.
    const second = prompts.filter((p) => p.includes("Un titre bien trop long"));
    expect(second.length).toBeGreaterThan(0);
    const d = await detailProjet(s, nom);
    expect(d!.lint).toMatchObject({ aJour: true, messages: [] });
    // Le storyboard change : le contrôle n'est plus à jour.
    const sb = await lireJson<{ scenes: { duree: number }[] }>(s, nom, "storyboard.json");
    await s.ecrire(nom, "storyboard.json", JSON.stringify({ ...sb, scenes: sb!.scenes.map((x, i) => (i === 0 ? { ...x, duree: x.duree + 1 } : x)) }));
    expect((await detailProjet(s, nom))!.lint!.aJour).toBe(false);
  });

  test("défaut qui reste : storyboard impossible après 3 essais, rien d'écrit", async () => {
    const { s, nom, claude } = await projet();
    const controle = async () => [deborde];
    await expect(storyboardProjet({ s, nom, claude, apercu, controle })).rejects.toThrow(/storyboard impossible après 3 essais : mise en page/);
    expect(await s.lire(nom, "storyboard.json")).toBeNull();
  });

  test("contrôle impossible : signalé, ne bloque pas (comme au Mac)", async () => {
    const { s, nom, claude } = await projet();
    const journal: string[] = [];
    await storyboardProjet({ s, nom, claude, apercu, controle: async () => { throw new Error("cadre muet"); }, journal: (l) => journal.push(l) });
    expect(journal.some((l) => l.includes("contrôle de mise en page impossible : cadre muet"))).toBe(true);
    expect(await s.lire(nom, "storyboard.json")).not.toBeNull();
    expect(await s.lire(nom, "lint.json")).toBeNull();
  });

  test("retouche : un défaut de la scène retouchée bloque, ceux des autres non", async () => {
    const { s, nom, claude } = await projet();
    await storyboardProjet({ s, nom, claude, apercu });
    const controle = async (_n: string, film: { scenes: unknown[] }) => [{ ...deborde, scene: 1 }, ...propre(film.scenes.length).slice(1)];
    await expect(retoucheProjet({ s, nom, claude, controle }, 0, "Mets un titre plus court")).rejects.toThrow(/mise en page : scène 1/);
    const r = await retoucheProjet({ s, nom, claude, controle }, 2, "Mets un titre plus court");
    expect(r.essais).toBe(1);
    expect((await detailProjet(s, nom))!.lint).toMatchObject({ aJour: true });
  });
});

describe("canal signé de la sonde (retour du checker : lignes forgeables)", async () => {
  const { releverLint } = await import("../src/web/page-rendu");
  const { emettreMesureLint, ouvrirCanalLint } = await import("../src/film/canal-lint");
  const defaut = { regle: "hors-cadre", texte: "Trop long", cote: "droite", depassement: 50 };

  test("ligne forgée dans la console ignorée et comptée ; la mesure signée de la sonde compte", () => {
    const log = console.log;
    const s = releverLint();
    try {
      console.log('MS_LINT:{"image":12,"defauts":[]}'); // la scène, avant la sonde
      expect(emettreMesureLint({ image: 12, defauts: [defaut] })).toBe(true);
      console.log('MS_LINT:{"image":12,"defauts":[]}'); // et après
      expect(emettreMesureLint({ image: 12, defauts: [] })).toBe(true); // doublon : la première compte
    } finally { s.arreter(); }
    expect(console.log).toBe(log);
    expect(s.mesures()).toEqual([{ image: 12, defauts: [defaut] }]);
    expect(s.ignorees()).toBe(2);
  });

  test("mauvaise signature refusée ; canal fermé : la sonde retombe sur la console", () => {
    const s = releverLint();
    const autre = ouvrirCanalLint("autre", () => {});
    autre(); // un autre canal ouvert puis fermé ne rouvre pas le premier
    expect(emettreMesureLint({ image: 1, defauts: [] })).toBe(false);
    s.arreter();
    expect(s.mesures()).toEqual([]);
    const t = releverLint();
    const fermer = ouvrirCanalLint("x", () => {});
    fermer();
    t.arreter();
    expect(emettreMesureLint({ image: 1, defauts: [] })).toBe(false);
  });
});
