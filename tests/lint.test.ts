import { describe, expect, test } from "bun:test";
import { analyserBoites, controlesParScene, decrireDefaut, imagesDeControle, type BoiteTexte } from "../src/film/mise-en-page";
import { avecPortLibre, lintFilm, messagesLint, portLibre, rassemblerLint } from "../src/rendu/lint";
import { createServer } from "node:net";
import { film } from "../src/film/schema";
import { tempsDesPoints } from "../src/storyboard/controles";
import { genererStoryboard } from "../src/storyboard/generer";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cadre = { largeur: 1920, hauteur: 1080 };

// Une boîte de texte : un rectangle par ligne, police de la hauteur de la ligne (pas de rognage), aucun conteneur coupant.
const boite = (groupe: number, texte: string, x: number, y: number, l: number, h: number, extra: Partial<BoiteTexte> = {}): BoiteTexte => ({
  groupe, texte, police: h, rects: [{ x, y, l, h }], coupes: [], ...extra,
});

describe("contrôle de mise en page : hors cadre", () => {
  test("un texte dans le cadre ne donne aucun défaut", () => {
    expect(analyserBoites([boite(1, "Bonjour", 100, 100, 400, 80)], cadre)).toEqual([]);
  });

  test("signale un texte qui sort à droite, avec le dépassement", () => {
    const d = analyserBoites([boite(1, "Un titre bien trop long", 1600, 100, 400, 80)], cadre);
    expect(d).toEqual([{ regle: "hors-cadre", texte: "Un titre bien trop long", cote: "droite", depassement: 80 }]);
  });

  test("tolère 2 px, pas 3", () => {
    expect(analyserBoites([boite(1, "Bord", 1522, 100, 400, 80)], cadre)).toEqual([]);
    expect(analyserBoites([boite(1, "Bord", 1523, 100, 400, 80)], cadre)).toHaveLength(1);
  });

  test("garde le côté qui dépasse le plus, un seul défaut par texte", () => {
    const d = analyserBoites([boite(1, "Coin", -10, 1050, 400, 80)], cadre);
    expect(d).toEqual([{ regle: "hors-cadre", texte: "Coin", cote: "bas", depassement: 50 }]);
  });

  test("cite le bloc entier quand le mot appartient à une ligne animée mot à mot", () => {
    const d = analyserBoites([boite(1, "semaines.", 1800, 100, 300, 80, { bloc: "Trouver le bon logiciel prend des semaines." })], cadre);
    expect(d[0]).toMatchObject({ texte: "Trouver le bon logiciel prend des semaines." });
  });

  test("ignore les textes vides ou faits d'espaces", () => {
    expect(analyserBoites([boite(1, "   ", 5000, 5000, 10, 10), boite(2, "", -900, 0, 10, 10)], cadre)).toEqual([]);
  });
});

describe("contrôle de mise en page : coupé", () => {
  const coupe = { x: 100, y: 100, l: 500, h: 200 };

  test("signale un texte qui dépasse son conteneur coupant", () => {
    const d = analyserBoites([boite(1, "Légende", 120, 120, 520, 60, { coupes: [coupe] })], cadre);
    expect(d).toEqual([{ regle: "coupe", texte: "Légende", cote: "droite", depassement: 40 }]);
  });

  test("tolère 2 px dans le conteneur", () => {
    expect(analyserBoites([boite(1, "Juste", 120, 120, 482, 60, { coupes: [coupe] })], cadre)).toEqual([]);
  });

  test("un conteneur aligné sur le cadre laisse la règle hors cadre parler seule", () => {
    const plein = { x: 0, y: 0, l: 1920, h: 1080 };
    const d = analyserBoites([boite(1, "Sort", 1700, 100, 400, 80, { coupes: [plein] })], cadre);
    expect(d.map((x) => x.regle)).toEqual(["hors-cadre"]);
  });

  test("la hauteur de ligne au-delà de la police ne compte pas (approximation de l'encre)", () => {
    // Ligne de 120 px pour une police de 80 px : l'encre occupe les 80 px du milieu, dans le conteneur.
    const b = boite(1, "Encre", 120, 90, 300, 120, { police: 80, coupes: [coupe] });
    expect(analyserBoites([b], cadre)).toEqual([]);
  });
});

describe("contrôle de mise en page : mot coupé", () => {
  test("un mot passé à la ligne en son milieu est signalé, une fois par bloc", () => {
    const d = analyserBoites([boite(1, "Productivité", 100, 100, 150, 80, { motsCoupes: ["Productivité"] }), boite(1, "Productivité", 100, 200, 150, 80, { motsCoupes: ["Productivité"] })], cadre);
    expect(d).toEqual([{ regle: "mot-coupe", texte: "Productivité", mot: "Productivité" }]);
  });
  test("sans mot coupé, rien", () => {
    expect(analyserBoites([boite(1, "No-code", 100, 100, 150, 80, { motsCoupes: [] })], cadre)).toEqual([]);
  });
});

describe("contrôle de mise en page : chevauchement", () => {
  test("signale deux textes distincts qui se recouvrent de plus de 15 %", () => {
    const d = analyserBoites([boite(1, "Titre", 100, 100, 400, 80), boite(2, "Sous-titre", 100, 150, 400, 80)], cadre);
    expect(d).toEqual([{ regle: "chevauchement", texte: "Titre", autre: "Sous-titre" }]);
  });

  test("15 % de la plus petite boîte ne suffit pas", () => {
    // Recouvrement de 12 px sur 80 : 15 % pile.
    expect(analyserBoites([boite(1, "A", 100, 100, 400, 80), boite(2, "B", 100, 168, 400, 80)], cadre)).toEqual([]);
  });

  test("les mots d'un même bloc ne se chevauchent pas entre eux", () => {
    expect(analyserBoites([boite(1, "Mot", 100, 100, 200, 80), boite(1, "suivant", 150, 100, 200, 80)], cadre)).toEqual([]);
  });

  test("une paire n'est signalée qu'une fois, même sur plusieurs lignes", () => {
    const a: BoiteTexte = { groupe: 1, texte: "Deux lignes", police: 80, rects: [{ x: 100, y: 100, l: 400, h: 80 }, { x: 100, y: 180, l: 400, h: 80 }], coupes: [] };
    const b = boite(2, "Dessus", 100, 120, 400, 120);
    expect(analyserBoites([a, b], cadre)).toHaveLength(1);
  });
});

describe("images contrôlées", () => {
  test("une image par scène, aux trois quarts, transitions déduites", () => {
    const f = { scenes: [{ duree: 2 }, { duree: 4 }, { duree: 3 }] };
    // Scène 1 : 0 à 60 ; scène 2 : 50 à 170 ; scène 3 : 160 à 250.
    expect(imagesDeControle(f, 30)).toEqual([45, 50 + 90, 160 + 68]);
  });
});

describe("images contrôlées des scènes à étapes", () => {
  test("une scène « points » est contrôlée à chaque point posé, pas seulement au dernier", () => {
    const pts = [{ titre: "Un", detail: "deux trois" }, { titre: "Quatre", detail: "cinq" }, { titre: "Six", detail: "sept" }];
    const f = { scenes: [{ type: "points", duree: 6, points: pts }, { type: "fin", duree: 4 }] };
    const t = tempsDesPoints(pts);
    const [points, fin] = controlesParScene(f as never, 30);
    expect(points).toEqual([Math.round((t[1] - 0.2) * 30), Math.round((t[2] - 0.2) * 30), 135]);
    expect(fin).toEqual([170 + 90]);
  });

  test("les défauts de toutes les images d'une scène sont réunis, sans doublon", () => {
    const d = '{"regle":"hors-cadre","texte":"Long","cote":"droite","depassement":40}';
    const lignes = [`MS_LINT:{"image":20,"defauts":[${d}]}`, `MS_LINT:{"image":45,"defauts":[${d}]}`, 'MS_LINT:{"image":90,"defauts":[]}'];
    expect(rassemblerLint(lignes, [[20, 45], [90]])).toEqual([
      { scene: 1, image: 45, defauts: [JSON.parse(d)] },
      { scene: 2, image: 90, defauts: [] },
    ]);
  });
});

// Chaque image du contrôle a son propre serveur Remotion, fermé sans être attendu : sur le même port, Chrome réutilise
// sa connexion vers l'ancien serveur, dont les téléchargements sont annulés (« cancelled », plantage onAbort).
describe("port du serveur de chaque image", () => {
  test("un port libre, différent à chaque appel", async () => {
    const ports = [await portLibre(), await portLibre(), await portLibre()];
    expect(new Set(ports).size).toBe(3);
    for (const p of ports) expect(p).toBeGreaterThan(1024);
    // Il est vraiment libre : on peut l'écouter.
    const serveur = createServer();
    await new Promise<void>((ok, ko) => { serveur.once("error", ko); serveur.listen(ports[0], "127.0.0.1", () => ok()); });
    await new Promise((ok) => serveur.close(ok));
  });

  test("portLibre ne tourne jamais sans fin : une sonde qui rend toujours le même port finit en erreur claire", async () => {
    let n = 0;
    const toujours = async () => { n++; return 40000; };
    await portLibre(toujours); // première fois : neuf
    await expect(portLibre(toujours)).rejects.toThrow(/port libre/);
    expect(n).toBeLessThanOrEqual(1 + 100);
  });
  test("port pris entre-temps : nouvel essai sur un autre port, les autres erreurs passent", async () => {
    const vus: number[] = [];
    const r = await avecPortLibre(async (port) => {
      vus.push(port);
      if (vus.length === 1) throw new Error(`You specified port ${port} to be used for the HTTP server, but it is not available.`);
      return "image";
    });
    expect(r).toBe("image");
    expect(vus).toHaveLength(2);
    expect(vus[0]).not.toBe(vus[1]);
    await expect(avecPortLibre(async () => { throw new Error("autre"); })).rejects.toThrow("autre");
  });
});

describe("journal de la sonde", () => {
  test("range les lignes MS_LINT par scène et ignore le reste de la console", () => {
    const lignes = [
      "Chargement…",
      'MS_LINT:{"image":140,"textes":3,"defauts":[{"regle":"hors-cadre","texte":"Trop long","cote":"droite","depassement":40}]}',
      'MS_LINT:{"image":45,"textes":2,"defauts":[]}',
    ];
    expect(rassemblerLint(lignes, [[45], [140], [228]])).toEqual([
      { scene: 1, image: 45, defauts: [] },
      { scene: 2, image: 140, defauts: [{ regle: "hors-cadre", texte: "Trop long", cote: "droite", depassement: 40 }] },
      { scene: 3, image: 228, defauts: [], erreur: "image non contrôlée" },
    ]);
  });

  test("une erreur de la sonde reste attachée à sa scène", () => {
    expect(rassemblerLint(['MS_LINT:{"image":45,"erreur":"racine du film introuvable"}'], [[45]]))
      .toEqual([{ scene: 1, image: 45, defauts: [], erreur: "racine du film introuvable" }]);
  });

  test("messages en clair, une ligne par défaut", () => {
    const r = rassemblerLint(['MS_LINT:{"image":140,"textes":1,"defauts":[{"regle":"coupe","texte":"Légende","cote":"bas","depassement":9}]}'], [[45], [140]]);
    expect(messagesLint(r)).toEqual(["scène 2 : le texte « Légende » est coupé en bas par son cadre (9 px), raccourcis-le"]);
  });
});

describe("storyboard : le contrôle de mise en page bloque et renvoie au modèle", () => {
  const dossier = mkdtempSync(join(tmpdir(), "ms-lint-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({
    url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [], paragraphes: [], texteSource: "Exemple",
    palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null,
  }));
  const reponse = JSON.stringify({ scenes: [
    { type: "accroche", duree: 3, lignes: ["Un titre beaucoup trop long"] },
    { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
  ] });

  test("un débordement refuse l'essai, le message part dans le prompt suivant", async () => {
    const prompts: string[] = [];
    let controles = 0;
    const f = await genererStoryboard(dossier, "", (p) => { prompts.push(p); return reponse; }, { reglages: {} },
      async () => (++controles === 1 ? ["scène 1 : le texte « Un titre beaucoup trop long » sort du cadre à droite (80 px), raccourcis-le"] : []));
    expect(f.scenes).toHaveLength(2);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("sort du cadre à droite (80 px), raccourcis-le");
  });

  test("trois refus de mise en page : storyboard impossible, avec la raison", async () => {
    await expect(genererStoryboard(dossier, "", () => reponse, { reglages: {} }, async () => ["scène 1 : défaut"]))
      .rejects.toThrow(/storyboard impossible après 3 essais : .*scène 1 : défaut/);
  });
});

describe("intégration : rendu réel d'un film fixture", () => {
  test("un détail insécable trop long sort du cadre en 9:16, la scène voisine passe", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-lint-int-"));
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, format: "9:16",
      scenes: [
        { type: "points", duree: 5, points: [{ titre: "Un titre", detail: "Uneligneinsécablebientroplonguepourtenirdanslacolonneprévue" }] },
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
      ],
    });
    const r = await lintFilm(dossier, f);
    expect(r.map((s) => s.erreur)).toEqual([undefined, undefined]);
    expect(r[0].defauts).toEqual([expect.objectContaining({ regle: "hors-cadre", cote: "droite" })]);
    expect(r[1].defauts).toEqual([]);
  }, 120_000);

  test("un premier point trop long est vu, même quand le dernier tient", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-lint-int-"));
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, format: "9:16",
      scenes: [
        { type: "points", duree: 6, points: [{ titre: "Un titre", detail: "Uneligneinsécablebientroplonguepourtenirdanslacolonneprévue" }, { titre: "Court", detail: "Tient bien." }] },
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
      ],
    });
    const r = await lintFilm(dossier, f);
    expect(r[0].defauts).toEqual([expect.objectContaining({ regle: "hors-cadre", cote: "droite" })]);
  }, 120_000);

  // Les barres passent en lignes quand les colonnes rendraient les étiquettes illisibles ; la courbe garde ses colonnes.
  test("une étiquette de graphique coupée au milieu d'un mot est vue ; des étiquettes longues passent en lignes", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-lint-int-"));
    const serie = (etiquettes: string[]) => etiquettes.map((etiquette, i) => ({ etiquette, valeur: 100 - i * 10 }));
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
      scenes: [
        { type: "graphique", duree: 5, forme: "courbe", titre: "Catégories", series: serie(["Électroencéphalographies", "Deux", "Trois", "Quatre", "Cinq", "Six"]) },
        { type: "graphique", duree: 5, forme: "barres", titre: "Catégories", series: serie(["Productivité", "Marketing & Acquisition", "Automatisation & No-code", "Développement & Tech", "Collaboration", "IA"]) },
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
      ],
    });
    const r = await lintFilm(dossier, f);
    expect(r[0].defauts).toEqual([expect.objectContaining({ regle: "mot-coupe", mot: "Électroencéphalographies" })]);
    expect(r[1].defauts).toEqual([]);
  }, 180_000);
});

describe("mot composé coupé à son trait d'union (suite du premier usage)", () => {
  test("« vous- / même » est un défaut ; une adresse protégée (rdv-site) ne l'est pas", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-lint-int-"));
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, format: "9:16",
      scenes: [
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "Prendre-rendez-vous-pour-en-parler-quinze-minutes-ensemble" },
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "En parler : link.morain.fr/rdv-site-internet-artisans" },
      ],
    });
    const r = await lintFilm(dossier, f);
    expect(r[0].defauts).toEqual([expect.objectContaining({ regle: "mot-coupe", mot: expect.stringContaining("Prendre-rendez-vous") })]);
    expect(r[1].defauts.filter((d) => d.regle === "mot-coupe")).toEqual([]);
  }, 180_000);
});

describe("pastille des sous-titres sur une boîte de contenu (retour du checker, 9:16)", () => {
  const cadre = { largeur: 1080, hauteur: 1920 };
  const pastille = { x: 200, y: 1500, l: 680, h: 120 };
  test("une carte dont le bas passe sous la pastille est un défaut, avec la hauteur recouverte", () => {
    const d = analyserBoites([], cadre, { pastilles: [pastille], contenus: [{ texte: "Avis indépendant", rect: { x: 90, y: 600, l: 900, h: 960 } }] });
    expect(d).toEqual([{ regle: "sous-titres", texte: "Avis indépendant", depassement: 60 }]);
  });
  test("une carte au-dessus de la pastille, ou un fond plein cadre, ne l'est pas", () => {
    expect(analyserBoites([], cadre, { pastilles: [pastille], contenus: [{ texte: "Avis", rect: { x: 90, y: 600, l: 900, h: 880 } }] })).toEqual([]);
    expect(analyserBoites([], cadre, { pastilles: [], contenus: [{ texte: "Avis", rect: { x: 90, y: 600, l: 900, h: 1300 } }] })).toEqual([]);
  });
  test("le message dit quoi faire", () => {
    expect(decrireDefaut(4, { regle: "sous-titres", texte: "Avis indépendant", depassement: 60 })).toMatch(/scène 4 : la pastille des sous-titres recouvre « Avis indépendant » \(60 px\)/);
  });

  test("intégration : une scène libre qui pose sa carte dans le bas du cadre est vue", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-lint-int-"));
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dossier, "libres"), { recursive: true });
    writeFileSync(join(dossier, "libres/01-carte.tsx"), `import { Fond, Carte, useCadre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const c = useCadre();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: c.marge, top: c.hauteur - 700, width: c.utile, height: 640 }}>
    <Carte style={{ height: "100%" }}><div style={{ fontSize: 60 }}>{props.titre}</div></Carte></div></Fond>;
}
`);
    const mots = ["Les", "avis", "sont", "indépendants."].map((texte, i) => ({ texte, debut: 0.2 + i * 0.4, fin: 0.55 + i * 0.4 }));
    const f = film.parse({
      da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, format: "9:16", sousTitres: true,
      scenes: [
        { type: "libre", duree: 4, intention: "Une carte d'avis", fichier: "libres/01-carte.tsx", props: { titre: "Avis indépendant" }, voix: { texte: "Les avis sont indépendants.", duree: 1.9, mots } },
        { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
      ],
    });
    const r = await lintFilm(dossier, f);
    expect(r[0].defauts).toContainEqual(expect.objectContaining({ regle: "sous-titres", texte: expect.stringContaining("Avis indépendant") }));
  }, 180_000);
});

describe("message renvoyé au modèle", () => {
  test("dit la scène, le texte, le sens du défaut et quoi faire", () => {
    expect(decrireDefaut(3, { regle: "hors-cadre", texte: "Un titre bien trop long", cote: "droite", depassement: 80 }))
      .toBe("scène 3 : le texte « Un titre bien trop long » sort du cadre à droite (80 px), raccourcis-le");
    expect(decrireDefaut(2, { regle: "coupe", texte: "Légende", cote: "bas", depassement: 12 }))
      .toBe("scène 2 : le texte « Légende » est coupé en bas par son cadre (12 px), raccourcis-le");
    expect(decrireDefaut(1, { regle: "chevauchement", texte: "Titre", autre: "Sous-titre" }))
      .toBe("scène 1 : le texte « Titre » chevauche « Sous-titre », raccourcis l’un des deux");
    expect(decrireDefaut(4, { regle: "mot-coupe", texte: "Productivité", mot: "Productivité" }))
      .toBe("scène 4 : le mot « Productivité » est coupé en deux lignes dans « Productivité », raccourcis le texte ou choisis un mot plus court");
  });

  test("coupe les textes longs à 60 caractères", () => {
    const long = "x".repeat(80);
    expect(decrireDefaut(1, { regle: "hors-cadre", texte: long, cote: "haut", depassement: 5 })).toContain(`« ${"x".repeat(59)}… »`);
  });
});

describe("visibilité pour la sonde (rendu dans la page, lot W1)", () => {
  test("un texte n'est caché que si sa visibilité diffère de celle autour du film", async () => {
    const { cacheDansLeFilm } = await import("../src/film/mise-en-page");
    // Rendu serveur : rien autour du film n'est caché.
    expect(cacheDansLeFilm("hidden", "visible")).toBe(true);
    expect(cacheDansLeFilm("visible", "visible")).toBe(false);
    // Rendu web : @remotion/web-renderer monte le film sous un conteneur « visibility: hidden », hérité partout.
    expect(cacheDansLeFilm("hidden", "hidden")).toBe(false);
    expect(cacheDansLeFilm("collapse", "visible")).toBe(true);
  });
});
