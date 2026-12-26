// Variantes de l'accroche (lot B5) : trois réécritures en un appel, chacune contrôlée, sans toucher au storyboard.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Scene } from "../src/film/schema";
import { lireVariantes, proposerVariantes } from "../src/storyboard/variantes";
import { appliquerVariante, memesTextes, peutVarier, variantesUtiles } from "../src/storyboard/variantes-pur";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const ouverture = { type: "ouverture", duree: 2, nom: "Atelier" };
const accroche = { type: "accroche", duree: 3, lignes: ["Portes ouvertes."], transition: "glissement" };
const fin = { type: "fin", duree: 5, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };
function dossier() {
  const d = mkdtempSync(join(tmpdir(), "ms-variantes-"));
  writeFileSync(join(d, "etude.json"), JSON.stringify({ texteSource: "Menuiserie, 12 chantiers par an." }));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes: [ouverture, accroche, fin] }));
  return d;
}
const v = (...lignes: string[]) => ({ type: "accroche", duree: 3, lignes });
const reponse = (...x: object[]) => JSON.stringify({ variantes: x });

describe("proposer", () => {
  test("trois variantes en un seul appel ; le storyboard ne bouge pas", async () => {
    const d = dossier();
    const avant = readFileSync(join(d, "storyboard.json"), "utf8");
    const prompts: string[] = [];
    const r = await proposerVariantes(d, 1, { appel: (p) => { prompts.push(p); return reponse(v("Un."), v("Deux."), v("Trois.")); }, controle: async () => [] });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("variantes");
    expect(r.choix.map((s) => (s as { lignes: string[] }).lignes[0])).toEqual(["Un.", "Deux.", "Trois."]);
    expect(readFileSync(join(d, "storyboard.json"), "utf8")).toBe(avant);
    expect(lireVariantes(d)).toMatchObject({ scene: 2, avant: { lignes: ["Portes ouvertes."] } });
  });
  test("une variante refusée est redemandée une fois, les bonnes restent", async () => {
    const d = dossier();
    const prompts: string[] = [];
    const r = await proposerVariantes(d, 1, { appel: (p) => { prompts.push(p); return prompts.length === 1 ? reponse(v("Un."), v("40 chantiers."), v("Un.")) : reponse(v("12 chantiers."), v("Trois.")); }, controle: async () => [] });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("40");
    expect(r.choix.map((s) => (s as { lignes: string[] }).lignes[0])).toEqual(["Un.", "12 chantiers.", "Trois."]);
  });
  test("deux appels au plus ; aucune bonne : échec avec sa raison, les variantes d'avant restent", async () => {
    const d = dossier();
    await proposerVariantes(d, 1, { appel: () => reponse(v("Un."), v("Deux."), v("Trois.")), controle: async () => [] });
    let n = 0;
    await expect(proposerVariantes(d, 1, { appel: () => { n++; return reponse(v("40 chantiers.")); }, controle: async () => [] })).rejects.toThrow(/40/);
    expect(n).toBe(2);
    expect(lireVariantes(d)?.choix).toHaveLength(3);
  });
  test("la mise en page écarte une variante", async () => {
    const r = await proposerVariantes(dossier(), 1, { appel: () => reponse(v("Un."), v("Deux."), v("Trois.")),
      controle: async (_d, f) => ((f.scenes[1] as { lignes: string[] }).lignes[0] === "Deux." ? ["scène 2 : le texte sort du cadre"] : []) });
    expect(r.choix).toHaveLength(2);
  });
  test("scène sans accroche : refus sans appel", async () => {
    const d = dossier();
    await expect(proposerVariantes(d, 0, { appel: () => { throw new Error("appelé"); } })).rejects.toThrow(/accroche/);
    expect(existsSync(join(d, "variantes.json"))).toBe(false);
  });
});

describe("choisir (dans la page)", () => {
  const scenes = [ouverture, accroche, fin] as Scene[];
  test("où proposer : une accroche, ou la première scène si elle porte un message", () => {
    expect(scenes.map((_, i) => peutVarier(scenes, i))).toEqual([false, true, false]);
    expect(peutVarier([fin] as Scene[], 0)).toBe(true);
    expect(peutVarier([{ type: "libre", duree: 4, intention: "x" }] as Scene[], 0)).toBe(false);
  });
  test("les réglages de la scène restent, sa durée ne raccourcit pas ; un mot-clé absent disparaît", () => {
    const s = appliquerVariante({ ...accroche, motCle: "ouvertes", duree: 4, fond: "fort" } as Scene, v("Un.") as Scene);
    expect(s).toEqual({ type: "accroche", duree: 4, lignes: ["Un."], transition: "glissement", fond: "fort" } as Scene);
  });
  test("la variante en place se reconnaît, réglages et ordre des champs à part", () => {
    expect(memesTextes({ lignes: ["Un."], duree: 4, type: "accroche", fond: "fort" } as Scene, v("Un.") as Scene)).toBe(true);
    expect(memesTextes(v("Un.") as Scene, v("Deux.") as Scene)).toBe(false);
  });
  test("variantes d'une scène déplacée ou changée de type : plus proposées", () => {
    const x = { scene: 2, date: "", avant: accroche as Scene, choix: [v("Un.") as Scene] };
    expect(variantesUtiles(x, scenes, 1)).toBe(x);
    expect(variantesUtiles(x, scenes, 2)).toBeNull();
    expect(variantesUtiles(x, [ouverture, fin, accroche] as Scene[], 1)).toBeNull();
    expect(variantesUtiles(null, scenes, 1)).toBeNull();
  });
});
