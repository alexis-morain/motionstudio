import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film, type Film } from "../src/film/schema";
import { avecCodes, fichiersManquants, preparerFilm, sansCodes } from "../src/rendu/preparer";
import { BANNIS, textesDeScene } from "../src/storyboard/controles";
import { ecrireSceneLibre, extraireCodeEtProps, modeleDeLEssai, slugIntention, type Outils } from "../src/libre/generer";
import { imagesDeLaScene } from "../src/rendu/apercu";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };
const libre = { type: "libre", duree: 5, intention: "Un tableau kanban des chantiers de l'atelier, une carte passe en Fait" };

const bon = (titre = "Chaque chantier à sa place") => `Voici la scène.
\`\`\`json
{ "titre": "${titre}", "colonnes": ["À faire", "Fait"] }
\`\`\`
\`\`\`tsx
import { Fond, MotsMontants, useZone, titre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const z = useZone();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: z.left, top: z.top }}><MotsMontants texte={props.titre} debut={0.3} style={{ ...titre }} /></div></Fond>;
}
\`\`\``;

function dossierFilm(scenes: unknown[] = [libre, fin]): { dossier: string; f: Film } {
  const dossier = mkdtempSync(join(tmpdir(), "ms-libre-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "Atelier de menuiserie à Tours. 12 chantiers par an.", titre: "Atelier", description: "", url: "https://atelier.fr" }));
  return { dossier, f: film.parse({ da, scenes }) };
}

// Outils simulés : réponses du modèle dans l'ordre, aperçu et relecture réglables.
function outils(reponses: string[], o: { defauts?: string[][]; relecture?: { ok: boolean; defauts: string[] }[] } = {}) {
  const appels: { modele: string; prompt: string }[] = [];
  let apercus = 0;
  let relectures = 0;
  const t: Outils = {
    appel: (prompt, modele) => { appels.push({ prompt, modele }); return { texte: reponses[appels.length - 1] ?? reponses.at(-1)!, cout: 0.01 }; },
    apercu: async () => ({ images: [{ format: "16:9", part: 0.6, chemin: "/x.png" }], defauts: o.defauts?.[apercus++] ?? [], erreurs: [] }),
    relecture: async () => ({ ...(o.relecture?.[relectures++] ?? { ok: true, defauts: [] }), cout: 0.005 }),
  };
  return { t, appels };
}

describe("scène libre dans le schéma", () => {
  test("une scène libre a une intention ; fichier et props sont posés par le moteur", () => {
    const f = film.parse({ da, scenes: [libre, fin] });
    expect(f.scenes[0]).toMatchObject({ type: "libre", props: {} });
    expect(() => film.parse({ da, scenes: [{ ...libre, fichier: "../evasion.tsx" }, fin] })).toThrow();
  });

  test("les textes d'une scène libre sont ceux de ses props, à toute profondeur", () => {
    const f = film.parse({ da, scenes: [{ ...libre, props: { titre: "A", cartes: [{ t: "B" }, { t: "C" }], n: 3 } }, fin] });
    expect(textesDeScene(f.scenes[0])).toEqual(["A", "B", "C"]);
  });

  test("sans fichier, le rendu refuse la scène en clair", () => {
    const { dossier, f } = dossierFilm();
    expect(fichiersManquants(f, dossier).join()).toContain("ms libre");
  });

  test("le code est lu dans le fichier pour le rendu, jamais écrit dans le storyboard", () => {
    const { dossier } = dossierFilm();
    const f = film.parse({ da, scenes: [{ ...libre, fichier: "libres/01-kanban.tsx" }, fin] });
    Bun.write(join(dossier, "libres/01-kanban.tsx"), "export default () => null;");
    return Bun.sleep(5).then(() => {
      const g = avecCodes(f, dossier);
      expect(g.scenes[0]).toMatchObject({ code: "export default () => null;" });
      expect(sansCodes(g).scenes[0]).not.toHaveProperty("code");
      expect(fichiersManquants(f, dossier)).toEqual([]);
    });
  });

  test("la durée d'une scène libre reste entre ses bornes", () => {
    const f = film.parse({ da, scenes: [{ ...libre, duree: 15 }, fin] });
    expect(preparerFilm(f).film.scenes[0].duree).toBe(8);
  });
});

describe("lecture de la réponse du modèle", () => {
  test("props en JSON et code en TSX, dans leurs blocs", () => {
    const r = extraireCodeEtProps(bon());
    expect(r.props).toEqual({ titre: "Chaque chantier à sa place", colonnes: ["À faire", "Fait"] });
    expect(r.code).toContain("export default function Scene");
  });

  test("sans bloc de code, une erreur claire", () => {
    expect(() => extraireCodeEtProps("rien")).toThrow(/tsx/);
  });

  test("nom de fichier tiré de l'intention", () => {
    expect(slugIntention("Un tableau kanban des chantiers de l'atelier")).toBe("tableau-kanban-chantiers");
  });

  test("images regardées : avant la transition de sortie", () => {
    expect(imagesDeLaScene(150, [0.2, 0.6, 0.95], true)).toEqual([30, 90, 138]);
    expect(imagesDeLaScene(150, [0.95], false)).toEqual([143]);
  });
});

describe("boucle d'écriture", () => {
  test("Sonnet aux deux premiers essais, Opus ensuite", () => {
    expect([1, 2, 3, 4].map(modeleDeLEssai)).toEqual(["standard", "standard", "fort", "fort"]);
  });

  test("un code refusé repart au modèle avec la raison, puis la scène est écrite", async () => {
    const { dossier, f } = dossierFilm();
    const dangereux = bon().replace("const z = useZone();", "const z = useZone(); fetch('https://x');");
    const { t, appels } = outils([dangereux, bon()]);
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.reussi).toBe(true);
    expect(r.essais).toBe(2);
    expect(appels[1].prompt).toContain("fetch");
    expect(r.film.scenes[0]).toMatchObject({ type: "libre", fichier: "libres/01-tableau-kanban-chantiers.tsx", props: { titre: "Chaque chantier à sa place" } });
    expect(readFileSync(join(dossier, "libres/01-tableau-kanban-chantiers.tsx"), "utf8")).toContain("export default");
    expect(r.film.scenes[0]).not.toHaveProperty("code");
  });

  test("le contrôle de mise en page et la relecture visuelle refusent aussi", async () => {
    const { dossier, f } = dossierFilm();
    const { t, appels } = outils([bon(), bon(), bon()], {
      defauts: [["le texte « X » sort du cadre à droite (12 px)"], [], []],
      relecture: [{ ok: false, defauts: ["le titre est illisible sur le fond"] }, { ok: true, defauts: [] }],
    });
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.essais).toBe(3);
    expect(appels[1].prompt).toContain("sort du cadre");
    expect(appels[2].prompt).toContain("illisible");
  });

  test("la consigne donne la liste exacte des mots bannis (le site peut en employer)", async () => {
    const { dossier, f } = dossierFilm();
    const { t, appels } = outils([bon()]);
    await ecrireSceneLibre(dossier, f, 0, { outils: t });
    for (const m of BANNIS) expect(appels[0].prompt).toContain(m);
  });

  test("chaque essai rappelle tous les refus précédents, pas seulement le dernier", async () => {
    const { dossier, f } = dossierFilm();
    const { t, appels } = outils([bon("Au cœur de l'atelier"), bon(), bon()], {
      relecture: [{ ok: false, defauts: ["la flèche recouvre le trait"] }, { ok: true, defauts: [] }],
    });
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.essais).toBe(3);
    expect(appels[2].prompt).toContain("flèche recouvre");
    expect(appels[2].prompt).toContain("au cœur de");
  });

  test("un chiffre absent du site est refusé ; le texte en dur aussi", async () => {
    const { dossier, f } = dossierFilm();
    const enDur = bon().replace("<MotsMontants", "<h1>Bienvenue</h1><MotsMontants");
    const { t, appels } = outils([bon("Plus de 40 chantiers"), enDur, bon("12 chantiers par an")]);
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.essais).toBe(3);
    expect(appels[1].prompt).toContain("40");
    expect(appels[2].prompt).toContain("Bienvenue");
  });

  test("après 4 refus, la scène passe sur son gabarit de repli", async () => {
    const repli = { type: "accroche", duree: 3, lignes: ["Chaque chantier à sa place"] };
    const { dossier, f } = dossierFilm([{ ...libre, repli, voix: { texte: "Tout est suivi." } }, fin]);
    const { t, appels } = outils(["pas de code"]);
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.reussi).toBe(false);
    expect(appels.map((a) => a.modele)).toEqual(["standard", "standard", "fort", "fort"]);
    expect(r.film.scenes[0]).toMatchObject({ type: "accroche", voix: { texte: "Tout est suivi." } });
  });

  test("les coûts des appels sont notés dans couts.json", async () => {
    const { dossier, f } = dossierFilm();
    const { t } = outils([bon()]);
    await ecrireSceneLibre(dossier, f, 0, { outils: t });
    const couts = JSON.parse(readFileSync(join(dossier, "couts.json"), "utf8"));
    expect(couts.postes.map((p: { poste: string }) => p.poste)).toEqual(["claude", "claude"]);
    expect(existsSync(join(dossier, "libres"))).toBe(true);
  });
});

describe("storyboard : scènes libres demandées", () => {
  const dossier = mkdtempSync(join(tmpdir(), "ms-sb-libre-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({
    url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [], paragraphes: [], texteSource: "Exemple",
    palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null,
  }));
  const demande = { type: "libre", duree: 5, intention: "Une barre de recherche où l'on tape le nom d'un outil", fichier: "libres/x.tsx", code: "volé", repli: { type: "accroche", duree: 3, lignes: ["Trouvez le bon outil"] } };
  const finS = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" };

  test("plus de deux scènes libres : refusé et renvoyé au modèle", async () => {
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const prompts: string[] = [];
    const trois = JSON.stringify({ scenes: [demande, demande, demande, finS] });
    const une = JSON.stringify({ scenes: [demande, finS] });
    await genererStoryboard(dossier, "", (p) => { prompts.push(p); return prompts.length === 1 ? trois : une; }, { reglages: {} },
      async () => [], async (_d, f) => f);
    expect(prompts[1]).toContain("2 au plus");
  });

  test("la scène libre est écrite par la boucle ; le storyboard ne garde ni le code ni ce que le modèle a inventé", async () => {
    const { genererStoryboard } = await import("../src/storyboard/generer");
    let vue: Film | null = null;
    const f = await genererStoryboard(dossier, "", () => JSON.stringify({ scenes: [demande, finS] }), { reglages: {} }, async () => [],
      async (_d, g) => {
        vue = g;
        return { ...g, scenes: g.scenes.map((s) => (s.type === "libre" ? { ...s, fichier: "libres/01-barre-recherche.tsx", props: { mot: "facturation" }, code: "x" } : s)) } as Film;
      });
    expect(vue!.scenes[0]).not.toHaveProperty("fichier");
    expect(vue!.scenes[0]).not.toHaveProperty("code");
    expect(f.scenes[0]).toMatchObject({ fichier: "libres/01-barre-recherche.tsx" });
    const ecrit = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(ecrit.scenes[0].code).toBeUndefined();
    expect(ecrit.scenes[0].props).toEqual({ mot: "facturation" });
  });
});

describe("quota de l'abonnement", () => {
  test("quota atteint : la boucle s'arrête sans repli ni autre essai", async () => {
    const repli = { type: "accroche", duree: 3, lignes: ["Chaque chantier à sa place"] };
    const { dossier, f } = dossierFilm([{ ...libre, repli }, fin]);
    let appels = 0;
    const t: Outils = {
      appel: () => { appels++; throw Object.assign(new Error("Limite du compte Claude atteinte : You've hit your 5-hour limit"), { quota: true }); },
      apercu: async () => ({ images: [], defauts: [], erreurs: [] }),
      relecture: async () => ({ ok: true, defauts: [], cout: 0 }),
    };
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(appels).toBe(1);
    expect(r.reussi).toBe(false);
    expect(r.film.scenes[0].type).toBe("libre");
    expect(r.erreur).toContain("limit");
  });
});

// Premier usage, défaut 3 : relecture dans le seul format du film, remarques qui ne refusent pas l'essai.
describe("scène libre : relecture plus rapide et moins sévère", () => {
  test("l'aperçu ne rend que le format du film, sauf demande des autres formats", async () => {
    const vus: string[][] = [];
    const { dossier, f } = dossierFilm();
    const { t } = outils([bon()]);
    const t2: Outils = { ...t, apercu: async (d, g, i, e, formats) => { vus.push(formats); return t.apercu(d, g, i, e, formats); } };
    await ecrireSceneLibre(dossier, { ...f, format: "4:5" }, 0, { outils: t2 });
    expect(vus).toEqual([["4:5"]]);
    await ecrireSceneLibre(dossier, { ...f, format: "4:5" }, 0, { outils: t2, formats: ["4:5", "16:9", "1:1", "9:16"] });
    expect(vus[1]).toEqual(["4:5", "16:9", "1:1", "9:16"]);
  });

  test("des remarques sans défaut bloquant acceptent l'essai, et sont rendues", async () => {
    const { dossier, f } = dossierFilm();
    const journal: string[] = [];
    const { t, appels } = outils([bon(), bon()], { relecture: [{ ok: true, defauts: [], remarques: ["le titre pourrait monter de 20 px"] }] });
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: (m) => journal.push(m) });
    expect(r.reussi).toBe(true);
    expect(r.essais).toBe(1);
    expect(appels.length).toBe(1);
    expect(r.remarques).toEqual(["le titre pourrait monter de 20 px"]);
    expect(journal.join("\n")).toContain("le titre pourrait monter");
  });

  test("la réponse de relecture sépare bloquants et remarques ; seules les bloquantes refusent", async () => {
    const { outilsReels } = await import("../src/libre/outils");
    const reponses = [
      '{"bloquants": [], "remarques": ["un peu de marge en bas"]}',
      '{"bloquants": ["le titre sort du cadre"], "remarques": []}',
      '{"ok": false, "defauts": ["ancienne forme"]}',
      "Pas bloquant. ```json\n{\"bloquants\": [], \"remarques\": [\"Pas bloquant : flèche un peu fine\"]}\n```",
    ];
    let k = 0;
    const claude = { branche: "local" as const, appeler: async () => ({ texte: reponses[k++], modele: "m", jetons: { entree: 0, sortie: 0 }, cout: 0, fournisseur: "x" }) };
    const rel = outilsReels(claude as never).relecture!;
    const a = await rel([], "i", "standard");
    expect(a).toMatchObject({ ok: true, defauts: [], remarques: ["un peu de marge en bas"] });
    expect(await rel([], "i", "standard")).toMatchObject({ ok: false, defauts: ["le titre sort du cadre"] });
    expect(await rel([], "i", "standard")).toMatchObject({ ok: false, defauts: ["ancienne forme"] });
    expect(await rel([], "i", "standard")).toMatchObject({ ok: true });
  });

  test("la consigne de relecture demande deux listes et définit ce qui bloque", async () => {
    const { consigneRelecture } = await import("../src/prompts/libre");
    const c = consigneRelecture([{ format: "4:5", part: 0.6, chemin: "/a.png" }], "une carte");
    expect(c).toContain('"bloquants"');
    expect(c).toContain('"remarques"');
    expect(c).toMatch(/bloquant[^\n]*(illisible|coupé|déborde)/i);
  });
});

describe("scène libre : intention chargée (suite du premier usage)", () => {
  const simplifiee = (code = bon()) => `\`\`\`intention
{ "intention": "Une carte d'avis au centre, une jauge de note qui se remplit", "raison": "aucun nom d'outil ni note dans les sources : deux alternatives vides ne se comparent pas" }
\`\`\`
${code}`;

  test("les deux premiers essais ne proposent pas de simplifier ; le troisième, si", async () => {
    const { dossier, f } = dossierFilm();
    const { t, appels } = outils([bon(), bon(), bon()], {
      relecture: [{ ok: false, defauts: ["contraire à l'intention"] }, { ok: false, defauts: ["carte vide"] }, { ok: true, defauts: [] }],
    });
    await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(appels[0].prompt).not.toContain("```intention");
    expect(appels[1].prompt).not.toContain("```intention");
    expect(appels[2].prompt).toContain("```intention");
  });

  test("une intention simplifiée remplace l'intention pour la relecture et dans la scène, raison au journal", async () => {
    const { dossier, f } = dossierFilm();
    const relues: string[] = [];
    const journal: string[] = [];
    const { t } = outils([bon(), bon(), simplifiee()], {
      relecture: [{ ok: false, defauts: ["contraire à l'intention"] }, { ok: false, defauts: ["carte vide"] }, { ok: true, defauts: [] }],
    });
    const t2: Outils = { ...t, relecture: async (im, intention, m) => { relues.push(intention); return t.relecture!(im, intention, m); } };
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t2, journal: (m) => journal.push(m) });
    expect(r.reussi).toBe(true);
    expect(relues[2]).toBe("Une carte d'avis au centre, une jauge de note qui se remplit");
    expect(r.film.scenes[0]).toMatchObject({ intention: "Une carte d'avis au centre, une jauge de note qui se remplit" });
    expect(r.intentionSimplifiee).toMatchObject({ avant: libre.intention, raison: expect.stringContaining("aucun nom d'outil") });
    expect(journal.join("\n")).toContain("intention simplifiée");
    expect(journal.join("\n")).toContain("aucun nom d'outil");
  });

  test("après simplification, le fichier de la scène porte le nom de l'intention retenue", async () => {
    const { dossier, f } = dossierFilm();
    const { t } = outils([bon(), bon(), simplifiee()], {
      relecture: [{ ok: false, defauts: ["x"] }, { ok: false, defauts: ["y"] }, { ok: true, defauts: [] }],
    });
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: () => {} });
    expect(r.fichier).toBe("libres/01-carte-avis-centre.tsx");
    expect(r.film.scenes[0]).toMatchObject({ fichier: "libres/01-carte-avis-centre.tsx" });
    expect(existsSync(join(dossier, "libres/01-carte-avis-centre.tsx"))).toBe(true);
  });

  test("échec après simplification : le résultat et l'erreur gardent l'intention simplifiée et sa raison", async () => {
    const { dossier, f } = dossierFilm();
    const refus = { ok: false, defauts: ["texte coupé"] };
    const { t } = outils([bon(), bon(), simplifiee(), bon()], { relecture: [refus, refus, refus, refus] });
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: () => {} });
    expect(r.reussi).toBe(false);
    expect(r.intentionSimplifiee).toMatchObject({ apres: "Une carte d'avis au centre, une jauge de note qui se remplit" });
    expect(r.erreur).toContain("intention simplifiée");
    expect(r.erreur).toContain("aucun nom d'outil");
  });

  test("une simplification proposée avant le troisième essai est ignorée", async () => {
    const { dossier, f } = dossierFilm();
    const { t } = outils([simplifiee()]);
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(r.film.scenes[0]).toMatchObject({ intention: libre.intention });
    expect(r.intentionSimplifiee).toBeUndefined();
  });

  test("la consigne interdit les barres vides à la place d'un texte manquant", async () => {
    const { dossier, f } = dossierFilm();
    const { t, appels } = outils([bon()]);
    await ecrireSceneLibre(dossier, f, 0, { outils: t });
    expect(appels[0].prompt).toMatch(/barre grise|bloc vide/);
  });
});
