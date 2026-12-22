import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { charteDuSujet, consigneCharte, validerCharte } from "../src/etude/charte-sujet";
import { etudeSansSite } from "../src/etude/etudier";
import { genererStoryboard } from "../src/storyboard/generer";

const bonne = { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", surface: "#ffffff", bordure: "#e2d9ca", rayon: { carte: 10, bouton: 999 },
  ombre: "douce", palette: ["#b5532a", "#3d5a40", "#22201c"], police: "Fraunces", ton: "Chaleureux et artisanal, phrases courtes" };

describe("charte selon le sujet, sans site (lot 2.3)", () => {
  test("le prompt donne le sujet et le brief", () => {
    const p = consigneCharte("Atelier Bois", "Portes ouvertes de la menuiserie le 14 mars");
    expect(p).toContain("Atelier Bois");
    expect(p).toContain("menuiserie");
    expect(p).toContain("Google Fonts");
  });

  test("une charte lisible passe ; contraste trop faible, accent invisible ou police absente : refus en clair", () => {
    expect(validerCharte(bonne).erreurs).toEqual([]);
    expect(validerCharte({ ...bonne, texte: "#d8d2c8" }).erreurs.join()).toContain("contraste");
    expect(validerCharte({ ...bonne, accent: "#efe9df" }).erreurs.join()).toContain("accent");
    expect(validerCharte({ ...bonne, police: "" }).erreurs.join()).toContain("police");
    expect(validerCharte({ ...bonne, fond: "beige" }).erreurs.join()).toContain("fond");
  });

  test("la charte est posée dans l'étude, la police téléchargée ; un essai refusé repart au modèle", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-charte-"));
    etudeSansSite(dossier, "Atelier Bois", "Portes ouvertes");
    const prompts: string[] = [];
    const reponses = [JSON.stringify({ ...bonne, texte: "#d8d2c8" }), JSON.stringify(bonne)];
    await charteDuSujet(dossier, (p) => { prompts.push(p); return reponses[prompts.length - 1]; },
      async (famille) => ({ police: { famille, fichiers: [{ poids: "400", chemin: "polices/fraunces-400.woff2" }] }, source: "google" as const }));
    expect(prompts[1]).toContain("contraste");
    const e = JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8"));
    expect(e.palette).toEqual({ fond: "#f4efe6", texte: "#22201c", accent: "#b5532a" });
    expect(e.charte).toMatchObject({ surface: "#ffffff", ombre: "douce" });
    expect(e.police.famille).toBe("Fraunces");
    expect(e.ton).toContain("artisanal");
    expect(e.charteSujet).toBe(true);
    // Réécrire l'étude sans site (nouveau brief) garde la charte choisie.
    etudeSansSite(dossier, "Atelier Bois", "Autre brief");
    expect(JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8")).palette.accent).toBe("#b5532a");
  });

  test("le storyboard d'un projet sans site demande d'abord la charte, une seule fois", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-charte-"));
    etudeSansSite(dossier, "Atelier Bois", "Portes ouvertes le 14 mars");
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ sansSite: true, brief: "Portes ouvertes le 14 mars" }));
    const fin = { type: "fin", duree: 4, marque: "Atelier Bois", phrase: "Une phrase courte.", cta: "Venez le 14 mars" };
    const prompts: string[] = [];
    const appel = (p: string) => { prompts.push(p); return p.includes("Google Fonts") ? JSON.stringify({ ...bonne, police: "Figtree" }) : JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Portes ouvertes le 14 mars"] }, fin] }); };
    const f = await genererStoryboard(dossier, "", appel, { reglages: {} }, async () => []);
    expect(f.da.accent).toBe("#b5532a");
    expect(prompts.filter((p) => p.includes("Google Fonts"))).toHaveLength(1);
    expect(prompts.at(-1)).toContain("Chaleureux");
    await genererStoryboard(dossier, "", appel, { reglages: {} }, async () => []);
    expect(prompts.filter((p) => p.includes("Google Fonts"))).toHaveLength(1);
  }, 30_000);
});
