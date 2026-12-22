// Premier usage, défaut 4 : la voix off dépassait la durée visée (39,1 s pour 30). Débit par voix, budget de mots
// calculé avec lui, et retouche automatique des voix les plus longues quand la durée réelle dépasse de plus de 10 %.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film, type Film } from "../src/film/schema";
import { budgetMotsVoix, debitVoix, dureeVoixEstimee } from "../src/storyboard/controles";
import { promptStoryboard } from "../src/prompts/storyboard";
import { raccourcirVoix, voixARaccourcir } from "../src/voix/raccourcir";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };

describe("débit par voix", () => {
  test("Thomas mesuré à 2,63 mots par seconde ; une voix inconnue prend le repli", () => {
    expect(debitVoix({ moteur: "mac", voix: "Thomas" })).toBe(2.63);
    expect(debitVoix({ moteur: "mac", voix: "Amélie" })).toBe(debitVoix(null));
    expect(debitVoix({ moteur: "mac", voix: "Amélie" }, { repli: 2.5, "mac:Amélie": 3.1 })).toBe(3.1);
    expect(debitVoix({ moteur: "elevenlabs", voix: "x" }, { repli: 2.5 })).toBe(2.5);
  });

  test("durée estimée et budget de mots suivent le débit de la voix", () => {
    const t = "un deux trois quatre cinq six sept huit neuf dix";
    expect(dureeVoixEstimee(t, 2.5)).toBeCloseTo(4, 5);
    expect(budgetMotsVoix(30, 2.5)).toBe(Math.round(27 * 2.5 * 0.9));
    expect(budgetMotsVoix(30, 2.63)).toBeLessThan(budgetMotsVoix(30, 2.8));
  });

  test("le prompt annonce le débit et le budget de la voix choisie", () => {
    const p = promptStoryboard({ etude: { titre: "T", description: "", h1: "", h2: [], boutons: [], paragraphes: [], langue: "fr", captures: null }, brief: "",
      options: { voix: true, duree: 30, voixOff: { moteur: "mac", voix: "Thomas" } } });
    expect(p).toContain("2,63 mots par seconde");
    expect(p).toContain(`Environ ${budgetMotsVoix(33, 2.63)} mots`);
  });
});

function filmParle(voix: string[], durees: number[]): Film {
  return film.parse({ da: DA, voixOff: { moteur: "mac", voix: "Thomas" }, scenes: voix.map((texte, i) => ({
    type: i === voix.length - 1 ? "fin" : "accroche", duree: durees[i] + 0.8,
    ...(i === voix.length - 1 ? { marque: "M", phrase: "Une phrase.", cta: "m.fr" } : { lignes: ["Une ligne."] }),
    voix: { texte, fichier: `voix/${i}.wav`, duree: durees[i] },
  })) });
}

describe("retouche des voix trop longues", () => {
  const mots = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");

  test("rien à faire sous 10 % de dépassement", () => {
    const f = filmParle([mots(20), mots(20), mots(8)], [7.6, 7.6, 3]);
    expect(voixARaccourcir(f, 32.5, [27, 30])).toEqual([]);
  });

  test("au-delà, les voix les plus longues d'abord, avec un nombre de mots visé", () => {
    const f = filmParle([mots(10), mots(30), mots(24), mots(8)], [3.8, 11.4, 9.1, 3]);
    const r = voixARaccourcir(f, 39.1, [27, 33]);
    expect(r[0].index).toBe(1);
    expect(r.map((x) => x.index)).not.toContain(3);
    for (const x of r) expect(x.motsVises).toBeLessThan(x.mots);
    // Les secondes à gagner (39,1 - 33) sont couvertes par les voix choisies.
    const gagne = r.reduce((s, x) => s + (x.mots - x.motsVises) / 2.63, 0);
    expect(gagne).toBeGreaterThanOrEqual(39.1 - 33 - 0.5);
  });

  test("une passe par la route retouche : seul le texte de la voix change, puis nouvelle synthèse", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-voix-"));
    const f = filmParle([mots(10), mots(30), mots(24), mots(8)], [3.8, 11.4, 9.1, 3]);
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(f));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 30 }));
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "x" }));
    const prompts: string[] = [];
    const appel = (p: string) => {
      prompts.push(p);
      const scene = JSON.parse(p.slice(p.indexOf("{", p.indexOf("Scène ")), p.lastIndexOf("}", p.indexOf("Scènes voisines")) + 1));
      return JSON.stringify({ ...scene, lignes: ["Autre ligne que je ne dois pas garder."], voix: { texte: "Voix raccourcie à douze mots pour tenir la durée du film visé." } });
    };
    let syntheses = 0;
    const synthese = async (d: string) => {
      syntheses++;
      const g = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
      return film.parse({ ...g, scenes: g.scenes.map((s: Film["scenes"][number]) => ({ ...s, voix: { ...s.voix, duree: s.voix!.texte.split(" ").length / 2.63 } })) });
    };
    const r = await raccourcirVoix(dossier, { appel, synthese, reelle: 39.1 });
    expect(r).not.toBeNull();
    expect(prompts.length).toBe(r!.retouchees.length);
    expect(prompts[0]).toMatch(/voix off[^\n]*\d+ mots au plus/);
    expect(syntheses).toBe(1);
    const g = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    for (const i of r!.retouchees) {
      expect(g.scenes[i].voix.texte).toBe("Voix raccourcie à douze mots pour tenir la durée du film visé.");
      expect(g.scenes[i].lignes).toEqual(["Une ligne."]);
    }
    expect(r!.apres).toBeLessThan(r!.avant);
  });

  test("une réponse plus longue que le nombre de mots visé est ignorée (la voix reste)", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-voix-"));
    const f = filmParle([mots(30), mots(8)], [11.4, 3]);
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(f));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 15 }));
    const r = await raccourcirVoix(dossier, { appel: () => JSON.stringify({ type: "accroche", voix: { texte: mots(40) } }), synthese: async () => f, reelle: 20 });
    expect(r!.retouchees).toEqual([]);
    expect(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")).scenes[0].voix.texte).toBe(mots(30));
  });
});
