// Premier usage, défaut 12 : étude, storyboard et scène libre n'affichaient rien pendant le calcul ; les refus étaient
// coupés à 300 caractères au milieu d'un mot (« alo »).
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { couperPhrase } from "../src/progres";
import { film } from "../src/film/schema";
import { ecrireSceneLibre, type Outils } from "../src/libre/generer";

describe("refus coupés à la fin d'une phrase", () => {
  test("court : intact ; long : coupé après la dernière phrase entière, sinon au dernier mot, avec une ellipse", () => {
    expect(couperPhrase("Texte court.", 300)).toBe("Texte court.");
    const long = "Première phrase assez longue pour compter. Deuxième phrase qui dépasse la limite fixée alors que";
    expect(couperPhrase(long, 60)).toBe("Première phrase assez longue pour compter. …");
    const sansPoint = "un mot puis un autre mot puis encore un mot sans aucune ponctuation alors";
    const r = couperPhrase(sansPoint, 40);
    expect(r.endsWith(" …")).toBe(true);
    expect(sansPoint.startsWith(r.slice(0, -2))).toBe(true);
    expect(sansPoint[r.length - 2]).toBe(" ");
  });
});

describe("progression lisible", () => {
  test("scène libre : essai n/4, puis écriture, aperçu, relecture", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-progres-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "Atelier", titre: "Atelier", description: "" }));
    const f = film.parse({ da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, scenes: [
      { type: "libre", duree: 5, intention: "Un tableau des chantiers de l'atelier, une carte passe en Fait" },
      { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois.", cta: "atelier.fr" },
    ] });
    const code = "```json\n{\"titre\": \"Atelier\"}\n```\n```tsx\nimport { Fond } from \"ms-kit\";\nexport default function Scene({ duree }: { duree: number }) { return <Fond dureeScene={duree} />; }\n```";
    const outils: Outils = {
      appel: () => ({ texte: code, cout: 0 }),
      apercu: async () => ({ images: [], defauts: [], erreurs: [] }),
      relecture: async () => ({ ok: true, defauts: [], cout: 0 }),
    };
    const journal: string[] = [];
    await ecrireSceneLibre(dossier, f, 0, { outils, journal: (m) => journal.push(m) });
    const texte = journal.join("\n");
    expect(texte).toMatch(/scène libre 1, essai 1\/4 \(standard\) : écriture/);
    expect(texte).toMatch(/essai 1\/4[^\n]*: aperçu/);
    expect(texte).toMatch(/essai 1\/4[^\n]*: relecture/);
  });

  test("storyboard : une ligne avant chaque appel à Claude", async () => {
    const { genererStoryboard } = await import("../src/storyboard/generer");
    const dossier = mkdtempSync(join(tmpdir(), "ms-progres-"));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const lignes: string[] = [];
    const log = console.log;
    console.log = (...a: unknown[]) => { lignes.push(a.join(" ")); };
    try {
      await genererStoryboard(dossier, "", () => JSON.stringify({ scenes: [
        { type: "accroche", duree: 3, lignes: ["Une ligne courte."] }, { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase.", cta: "exemple.fr" },
      ] }), { reglages: {} }, async () => []);
    } finally { console.log = log; }
    expect(lignes.join("\n")).toMatch(/storyboard : essai 1\/3, appel à Claude/);
    expect(lignes.join("\n")).toMatch(/storyboard : essai 1\/3, contrôle de mise en page/);
  });
});
