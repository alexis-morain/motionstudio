// Directions visuelles à la demande (lot B2) : trois styles en un appel, chacun contrôlé, sans toucher au storyboard.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DA, Film } from "../src/film/schema";
import { lireDirections, proposerDirections } from "../src/storyboard/directions";
import { appliquerStyle, memeStyle, scenesTemoins, styleDe } from "../src/storyboard/directions-pur";

const police = { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] };
const da = { fond: "#ffffff", texte: "#111111", accent: "#d9480f", police, logo: null as string | null, logoFond: null, sombre: { fond: "#101010" } };
const scenes = [{ type: "ouverture", duree: 2, nom: "Atelier" }, { type: "accroche", duree: 3, lignes: ["Portes ouvertes."] }, { type: "fin", duree: 5, marque: "Atelier", phrase: "Du bois.", cta: "Visitez atelier.fr" }];
function dossier(plus: object = {}) {
  const d = mkdtempSync(join(tmpdir(), "ms-directions-"));
  writeFileSync(join(d, "etude.json"), JSON.stringify({ titre: "Atelier", texteSource: "Menuiserie." }));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da: { ...da, ...plus }, scenes }));
  return d;
}
const dir = (nom: string, fond: string, accent: string, plus: object = {}) => ({ nom, raison: "Un style calme et net.", fond, texte: "#101418", accent, police: "Lora", ...plus });
const A = dir("Papier", "#f4efe6", "#8a3b12");
const B = dir("Glacier", "#e8f1f7", "#0b5c8a");
const C = dir("Nuit", "#0f1420", "#ffb454", { texte: "#f5f7fa" });
const reponse = (...x: object[]) => JSON.stringify({ directions: x });
const telecharger = async (famille: string) => famille === "Inconnue"
  ? { police, source: "repli" as const }
  : { police: { famille, fichiers: [{ poids: "700", chemin: `polices/${famille}.woff2` }] }, source: "google" as const };
const base = { telecharger, controle: async () => [] as string[] };

describe("proposer", () => {
  test("trois directions en un seul appel ; le storyboard ne bouge pas", async () => {
    const d = dossier();
    const avant = readFileSync(join(d, "storyboard.json"), "utf8");
    const prompts: string[] = [];
    const r = await proposerDirections(d, { ...base, appel: (p) => { prompts.push(p); return reponse(A, B, C); } });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("#d9480f");
    expect(r.choix.map((x) => x.nom)).toEqual(["Papier", "Glacier", "Nuit"]);
    expect(r.choix[0].style.police?.famille).toBe("Lora");
    expect(r.avant.fond).toBe("#ffffff");
    expect(readFileSync(join(d, "storyboard.json"), "utf8")).toBe(avant);
    expect(lireDirections(d)).toEqual(r);
  });
  test("illisible, police inconnue ou doublon : redemandés une fois avec la raison", async () => {
    const prompts: string[] = [];
    const r = await proposerDirections(dossier(), { ...base, appel: (p) => {
      prompts.push(p);
      return prompts.length === 1 ? reponse(A, dir("Pâle", "#ffffff", "#0b5c8a", { texte: "#999999" }), dir("Autre", "#e8f1f7", "#0b5c8a", { police: "Inconnue" })) : reponse(A, B, C);
    } });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("contraste");
    expect(prompts[1]).toContain("Inconnue");
    expect(r.choix.map((x) => x.nom)).toEqual(["Papier", "Glacier", "Nuit"]);
  });
  test("texte secondaire illisible : refusé", async () => {
    await expect(proposerDirections(dossier(), { ...base, appel: () => reponse({ ...A, texteSecondaire: "#e0dace" }) })).rejects.toThrow(/secondaire/);
  });
  test("deux appels au plus ; aucune bonne : échec, les directions d'avant restent", async () => {
    const d = dossier();
    await proposerDirections(d, { ...base, appel: () => reponse(A, B, C) });
    let n = 0;
    await expect(proposerDirections(d, { ...base, appel: () => { n++; return reponse({ ...A, texte: "#dddddd" }); } })).rejects.toThrow(/aucune direction valable/);
    expect(n).toBe(2);
    expect(lireDirections(d)?.choix).toHaveLength(3);
  });
  test("« 3 autres » : celles d'avant sont annoncées au modèle, et refusées si elles reviennent", async () => {
    const d = dossier();
    await proposerDirections(d, { ...base, appel: () => reponse(A, B, C) });
    const prompts: string[] = [];
    const D = dir("Sable", "#efe3cf", "#7a2e0e"), E = dir("Menthe", "#e3f3ea", "#0d6b46"), F = dir("Encre", "#141018", "#ff8a7a", { texte: "#f7f5fa" });
    const r = await proposerDirections(d, { ...base, appel: (p) => { prompts.push(p); return prompts.length === 1 ? reponse(A, D, E) : reponse(F); } });
    expect(prompts[0]).toContain("Glacier : fond #e8f1f7");
    expect(prompts[1]).toContain("« Papier » : direction déjà proposée");
    expect(r.choix.map((x) => x.nom)).toEqual(["Sable", "Menthe", "Encre"]);
  });
  test("mise en page : un défaut nouveau écarte, un défaut déjà là ne compte pas ; lint.json du film gardé", async () => {
    const d = dossier();
    const controle = async (x: string, f: Film) => {
      writeFileSync(join(x, "lint.json"), f.da.fond);
      return ["scène 3 : texte petit", ...(f.da.fond === B.fond ? ["scène 2 : le texte sort du cadre"] : [])];
    };
    const r = await proposerDirections(d, { ...base, controle, appel: () => reponse(A, B, C) });
    expect(r.choix.map((x) => x.nom)).toEqual(["Papier", "Nuit"]);
    expect(readFileSync(join(d, "lint.json"), "utf8")).toBe("#ffffff");
  });
  test("logo sans pastille : il garde son fond quand celui du film change nettement", async () => {
    const r = await proposerDirections(dossier({ logo: "logo.png" }), { ...base, appel: () => reponse(A, B, C) });
    expect(r.choix.map((x) => x.style.logoFond)).toEqual([null, null, "#ffffff"]);
  });
  test("film absent : aucun appel", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-directions-"));
    await expect(proposerDirections(d, { ...base, appel: () => { throw new Error("appelé"); } })).rejects.not.toThrow(/appelé/);
    expect(existsSync(join(d, "directions.json"))).toBe(false);
  });
});

describe("choisir (dans la page)", () => {
  const complet = { ...da, logo: "logo.png", surface: "#fafafa" } as unknown as DA;
  const style = { fond: "#0f1420", texte: "#f5f7fa", accent: "#ffb454", police, logoFond: "#ffffff" } as ReturnType<typeof styleDe>;
  test("le style remplace tout le style, le logo reste ; revenir à « Avant » rend l'original", () => {
    const x = appliquerStyle(complet, style);
    expect(x).toEqual({ ...style, logo: "logo.png" } as DA);
    expect(appliquerStyle(x, styleDe(complet))).toEqual(complet);
  });
  test("le style en place se reconnaît, quel que soit l'ordre des champs ou le logo", () => {
    expect(memeStyle(appliquerStyle(complet, style), style)).toBe(true);
    expect(memeStyle(complet, style)).toBe(false);
    expect(memeStyle({ ...complet, logo: null }, styleDe(complet))).toBe(true);
  });
  test("scènes montrées : l'accroche (sinon la première qui n'est pas libre), puis une scène sur le fond ordinaire", () => {
    const de = (...types: string[]) => scenesTemoins(types.map((type) => ({ type })) as Film["scenes"]);
    expect(de("ouverture", "accroche", "fin")).toEqual([1]);
    expect(de("libre", "fin")).toEqual([1]);
    expect(de("accroche", "points", "site", "fin")).toEqual([0, 2]);
    expect(de("site", "points")).toEqual([0, 1]);
  });
});
