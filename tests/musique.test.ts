import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ajouterPoste, cumul, lireCouts, PLAFONDS, peutDepenser, verifierPlafond, ecrireCouts } from "../src/couts";
import { choisirModele, empreinteMusique, musiqueDuFilm, promptMusique } from "../src/musique/generer";
import { lireSections, extraireReponseLyria, type FournisseurMusique } from "../src/musique/fournisseur";
import { caler, detecterAttaques, tempsFortsDuFichier } from "../src/musique/temps-forts";

const TMP = mkdtempSync("/private/tmp/ms-musique-");

describe("couts", () => {
  test("cumul par poste, ajout pur", () => {
    let c = lireCouts(join(TMP, "absent"));
    expect(c.postes).toEqual([]);
    c = ajouterPoste(c, { quoi: "clip", poste: "musique", fournisseur: "lyria", cout: 0.04, devise: "USD" });
    c = ajouterPoste(c, { quoi: "voix", poste: "voix", fournisseur: "mac", cout: 0, devise: "USD" });
    expect(cumul(c, "musique")).toBeCloseTo(0.04);
    expect(c.postes[0].date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
  test("plafond musique 0,25 $ : refus avant l'appel", () => {
    expect(PLAFONDS.musique).toEqual({ max: 0.25, devise: "USD" });
    let c = lireCouts(join(TMP, "absent"));
    for (let i = 0; i < 3; i++) c = ajouterPoste(c, { quoi: "3.5", poste: "musique", fournisseur: "lyria", cout: 0.08, devise: "USD" });
    expect(peutDepenser(c, "musique", 0.01)).toBe(true); // 0,24 + 0,01 = 0,25
    expect(peutDepenser(c, "musique", 0.08)).toBe(false);
    expect(() => verifierPlafond(c, "musique", 0.08)).toThrow(/plafond/);
    expect(() => verifierPlafond(c, "musique", 0.01)).not.toThrow();
  });
  test("poste sans plafond toujours permis", () => {
    expect(peutDepenser(lireCouts(join(TMP, "absent")), "claude", 99)).toBe(true);
  });
  test("lecture et écriture", () => {
    const d = join(TMP, "film-couts");
    mkdirSync(d);
    const c = ajouterPoste(lireCouts(d), { quoi: "x", poste: "images", fournisseur: "p", cout: 0.1, devise: "EUR" });
    ecrireCouts(d, c);
    expect(lireCouts(d).postes).toHaveLength(1);
  });
  test("couts.json abîmé : repart de zéro", () => {
    const d = join(TMP, "film-abime");
    mkdirSync(d);
    writeFileSync(join(d, "couts.json"), "{pas du json");
    expect(lireCouts(d).postes).toEqual([]);
  });
});

describe("modèle et empreinte", () => {
  test("Clip jusqu'à 30 s, 3.5 au-delà", () => {
    expect(choisirModele(12).id).toBe("clip");
    expect(choisirModele(30).id).toBe("clip");
    expect(choisirModele(30.2).id).toBe("3.5");
    expect(choisirModele(30).cout).toBe(0.04);
    expect(choisirModele(60).cout).toBe(0.08);
  });
  test("empreinte : durée arrondie, humeur, prompt", () => {
    const a = empreinteMusique(24.2, "calme", "p");
    expect(empreinteMusique(23.8, "calme", "p")).toBe(a);
    expect(empreinteMusique(26, "calme", "p")).not.toBe(a);
    expect(empreinteMusique(24, "énergique", "p")).not.toBe(a);
    expect(empreinteMusique(24, "calme", "autre")).not.toBe(a);
  });
  test("prompt : humeur, durée, rythme", () => {
    const p = promptMusique({ humeur: "chaleureux", dureeS: 25, nbScenes: 5 });
    expect(p).toContain("chaleureux");
    expect(p).toContain("25");
    expect(p.toLowerCase()).toContain("instrumental");
  });
});

describe("fournisseur", () => {
  test("lireSections : horodatages", () => {
    expect(lireSections("[0:00] Intro\n[0:12] Drop\n[0:24.5] Outro")).toEqual([0, 12, 24.5]);
    expect(lireSections("<instrumental>")).toEqual([]);
  });
  test("extraireReponseLyria", () => {
    const mp3 = Buffer.from("abc").toString("base64");
    const r = extraireReponseLyria({
      result: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "[0:05] a" }, { inlineData: { mimeType: "audio/mpeg", data: mp3 } }] } }] },
      _treg: { http_status: 200, charged_micro: 40000 },
    });
    expect(r.mp3.toString()).toBe("abc");
    expect(r.cout).toBeCloseTo(0.04);
    expect(r.sections).toEqual([5]);
    expect(() => extraireReponseLyria({ result: { candidates: [] } })).toThrow();
  });
});

function filmFictif(dossier: string, durees: number[]) {
  mkdirSync(dossier, { recursive: true });
  const scenes = durees.map((d, i) => (i === durees.length - 1 ? { type: "fin", duree: d, nom: "x" } : { type: "accroche", duree: d, nom: "x" }));
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ scenes }));
}

describe("musiqueDuFilm (fournisseur simulé)", () => {
  function faux(appels: unknown[]): FournisseurMusique {
    return {
      nom: "faux",
      async generer(d) {
        appels.push(d);
        const f = join(TMP, `brut-${appels.length}.mp3`);
        const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=30", f]);
        expect(r.exitCode).toBe(0);
        return { fichier: f, cout: 0.04, fournisseur: "faux" };
      },
    };
  }
  test("génère, coupe à la durée, écrit les coûts, puis cache", async () => {
    const d = join(TMP, "film-a");
    filmFictif(d, [5, 6, 7]); // 18 s moins 2 transitions de 10 images
    const appels: unknown[] = [];
    const r = await musiqueDuFilm(d, { humeur: "calme" }, { fournisseur: faux(appels) });
    expect(appels).toHaveLength(1);
    expect(r.credit).toBe("Musique générée par Lyria (Google), via treg");
    expect(existsSync(join(d, r.chemin))).toBe(true);
    const duree = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(d, r.chemin)]).stdout.toString());
    expect(duree).toBeGreaterThan(17.0);
    expect(duree).toBeLessThan(18.6);
    expect(lireCouts(d).postes).toHaveLength(1);
    // même demande : cache, aucun appel de plus
    await musiqueDuFilm(d, { humeur: "calme" }, { fournisseur: faux(appels) });
    expect(appels).toHaveLength(1);
    expect(lireCouts(d).postes).toHaveLength(1);
  });
  test("plafond atteint : refus avant l'appel", async () => {
    const d = join(TMP, "film-b");
    filmFictif(d, [5, 6, 7]);
    let c = lireCouts(d);
    for (let i = 0; i < 6; i++) c = ajouterPoste(c, { quoi: "x", poste: "musique", fournisseur: "lyria", cout: 0.04, devise: "USD" });
    ecrireCouts(d, c);
    const appels: unknown[] = [];
    await expect(musiqueDuFilm(d, { humeur: "calme" }, { fournisseur: faux(appels) })).rejects.toThrow(/plafond/);
    expect(appels).toHaveLength(0);
  });
});

describe("temps forts", () => {
  function clics(hz: number, secondes: number, pas: number): Float32Array {
    const x = new Float32Array(Math.round(hz * secondes));
    for (let t = 0.3; t < secondes; t += pas) for (let k = 0; k < 150; k++) x[Math.round(t * hz) + k] = Math.sin(k * 0.5);
    return x;
  }
  test("detecterAttaques : clics réguliers", () => {
    const t = detecterAttaques(clics(11025, 5, 0.5), 11025);
    expect(t.length).toBeGreaterThanOrEqual(9);
    expect(Math.abs(t[0] - 0.3)).toBeLessThan(0.05);
    expect(Math.abs(t[1] - t[0] - 0.5)).toBeLessThan(0.05);
  });
  test("silence : aucune attaque", () => {
    expect(detecterAttaques(new Float32Array(11025 * 3), 11025)).toEqual([]);
  });
  test("tempsFortsDuFichier : MP3 synthétique ffmpeg", async () => {
    const f = join(TMP, "clics.wav");
    const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc=if(lt(mod(t\\,0.5)\\,0.02)\\,sin(2*PI*1000*t)\\,0):s=22050:d=5", f]);
    expect(r.exitCode).toBe(0);
    const t = await tempsFortsDuFichier(f);
    expect(t.length).toBeGreaterThanOrEqual(8);
    expect(t.some((x) => Math.abs(x - 2) < 0.06)).toBe(true);
  });
});

describe("caler (pur)", () => {
  const FPS = 30;
  const T = 10;
  // coupe i, en secondes : somme des durées jusqu'à i, moins i transitions, plus une demi-transition
  const coupes = (d: number[]) => d.slice(0, -1).map((_, i) => d.slice(0, i + 1).reduce((s, x) => s + Math.round(x * FPS), 0) / FPS - (i * T + T / 2) / FPS);
  const large = (d: number[]): [number, number][] => d.map((x) => [x - 2, x + 2]);

  test("une coupe proche d'un temps fort s'y pose", () => {
    const d = [4, 4, 4];
    const [c0] = coupes(d);
    const tf = [c0 + 0.2];
    const r = caler(d, tf, large(d), FPS, T);
    expect(Math.abs(coupes(r)[0] - tf[0])).toBeLessThan(1 / FPS);
  });
  test("jamais plus de 0,25 s de décalage", () => {
    const d = [4, 4, 4];
    const [c0] = coupes(d);
    const r = caler(d, [c0 + 0.6], large(d), FPS, T);
    expect(r).toEqual(d);
  });
  test("bornes respectées", () => {
    const d = [4, 4, 4];
    const [c0] = coupes(d);
    const r = caler(d, [c0 + 0.2], [[4, 4.05], [3, 5], [3, 5]], FPS, T);
    expect(r[0]).toBeLessThanOrEqual(4.05 + 1e-9);
    expect(r[0]).toBeGreaterThanOrEqual(4);
  });
  test("durée totale gardée, coupes suivantes inchangées", () => {
    const d = [4, 4, 4, 4];
    const avant = coupes(d);
    const r = caler(d, [avant[0] + 0.2], large(d), FPS, T);
    expect(r.reduce((s, x) => s + x, 0)).toBeCloseTo(d.reduce((s, x) => s + x, 0), 5);
    const apres = coupes(r);
    expect(apres[1]).toBeCloseTo(avant[1], 5);
    expect(apres[2]).toBeCloseTo(avant[2], 5);
  });
  test("plusieurs coupes calées à la suite", () => {
    const d = [4, 4, 4, 4];
    const c = coupes(d);
    const tf = [c[0] - 0.15, c[1] + 0.1, c[2] - 0.2];
    const r = caler(d, tf, large(d), FPS, T);
    const a = coupes(r);
    for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - tf[i])).toBeLessThan(1 / FPS + 1e-9);
  });
  test("sans temps fort ou une seule scène : inchangé", () => {
    expect(caler([4, 4], [], large([4, 4]), FPS, T)).toEqual([4, 4]);
    expect(caler([5], [1, 2], [[3, 6]], FPS, T)).toEqual([5]);
  });
  test("durées en images entières", () => {
    const d = [4, 4, 4];
    const r = caler(d, [coupes(d)[0] + 0.17], large(d), FPS, T);
    for (const x of r) expect(Math.abs(x * FPS - Math.round(x * FPS))).toBeLessThan(1e-9);
  });
});
