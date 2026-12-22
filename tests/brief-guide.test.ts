import { describe, expect, test } from "bun:test";
import { consigneBriefGuide, lireBriefGuide } from "../src/storyboard/brief";

describe("brief guidé (lot 5.3)", () => {
  test("quatre champs facultatifs, nettoyés ; vides : rien", () => {
    expect(lireBriefGuide({ histoire: "  Un artisan débordé retrouve ses soirées ", look: "", autre: "x" })).toEqual({ histoire: "Un artisan débordé retrouve ses soirées" });
    expect(lireBriefGuide(undefined)).toEqual({});
    expect(consigneBriefGuide({})).toBe("");
  });

  test("chaque champ a sa place dans la consigne", () => {
    const c = consigneBriefGuide({ histoire: "Du chantier au devis signé", rythme: "Lent au début, rapide à la fin", look: "Sombre, cuivré", fin: "Demandez votre devis : 02 47 00 00 00" });
    expect(c).toContain("Histoire (du début à la fin) : Du chantier au devis signé");
    expect(c).toContain("Rythme : Lent au début");
    expect(c).toContain("Look : Sombre, cuivré");
    expect(c).toContain("scène \"fin\"");
    expect(c).toContain("02 47 00 00 00");
  });

  test("un brief trop long est refusé", () => {
    expect(() => lireBriefGuide({ histoire: "x".repeat(801) })).toThrow(/800/);
  });
});

test("le storyboard reçoit le brief guidé du projet", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { genererStoryboard } = await import("../src/storyboard/generer");
  const dossier = mkdtempSync(join(tmpdir(), "ms-guide-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
    paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
  writeFileSync(join(dossier, "projet.json"), JSON.stringify({ briefGuide: { fin: "Appelez le 02 47 00 00 00" } }));
  const prompts: string[] = [];
  const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "Appelez le 02 47 00 00 00" };
  await genererStoryboard(dossier, "", (p) => { prompts.push(p); return JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Une ligne."] }, fin] }); }, undefined, async () => []);
  expect(prompts[0]).toContain("Appelez le 02 47 00 00 00");
  expect(prompts).toHaveLength(1); // le numéro vient du brief guidé : sourcé
});

test("le prompt du storyboard donne la liste exacte des mots bannis", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { genererStoryboard } = await import("../src/storyboard/generer");
  const { BANNIS } = await import("../src/storyboard/controles");
  const dossier = mkdtempSync(join(tmpdir(), "ms-bannis-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
    paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
  const prompts: string[] = [];
  const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "Voir exemple.fr" };
  await genererStoryboard(dossier, "", (p) => { prompts.push(p); return JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Une ligne."] }, fin] }); }, undefined, async () => []);
  for (const m of BANNIS) expect(prompts[0]).toContain(m);
});
