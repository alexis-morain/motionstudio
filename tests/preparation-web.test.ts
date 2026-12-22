// Préparation du rendu sans disque (lot W2/W3) : même résultat que le chemin du rendu serveur (preparerFilm, avecCodes,
// pistes de bruitages), les fichiers étant lus par un lecteur (disque, OPFS ou HTTP).
import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fichiersDuFilm, preparerRenduWeb } from "../src/film/preparation";
import { avecCodes, preparerFilm } from "../src/rendu/preparer";
import { lireBruitages } from "../src/bruitages";
import { pistesBruitages, reperesBruitages } from "../src/film/reperes-sfx";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/f.woff2" }] }, logo: "logo.png", logoFond: null };
const STORYBOARD = {
  da: DA, format: "16:9", musique: null, maquettes: "plat", voixOff: null, bruitages: true,
  scenes: [
    { type: "accroche", duree: 3, lignes: ["Une accroche"], voix: { texte: "Bonjour", fichier: "voix/01.wav", duree: 1 } },
    { type: "libre", duree: 4, intention: "Une scène libre de démonstration", fichier: "libres/02-demo.tsx", props: {} },
    { type: "video", duree: 4, titre: "Visite", fichier: "videos/visite.mp4" },
    { type: "fin", duree: 3, marque: "M", phrase: "P.", cta: "m.fr" },
  ],
};
const FICHIERS: Record<string, string> = {
  "storyboard.json": JSON.stringify(STORYBOARD),
  "libres/02-demo.tsx": "export default () => null;",
  "videos/visite.clics.json": JSON.stringify({ largeur: 100, hauteur: 50, clics: [{ t: 1, x: 2, y: 3 }] }),
};
const lecteur = { texte: async (c: string) => FICHIERS[c] ?? null };

describe("preparerRenduWeb", () => {
  test("même film que le rendu serveur (durées, code des scènes libres, clics)", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-prep-"));
    for (const [c, t] of Object.entries(FICHIERS)) { mkdirSync(join(d, c, ".."), { recursive: true }); writeFileSync(join(d, c), t); }
    const serveur = avecCodes(preparerFilm(STORYBOARD).film, d);
    const r = await preparerRenduWeb(lecteur, lireBruitages());
    expect(r.film).toEqual(serveur);
    const libre = r.film.scenes[1];
    expect(libre.type === "libre" && libre.code).toBe("export default () => null;");
    const video = r.film.scenes[2];
    expect(video.type === "video" && video.clics?.clics.length).toBe(1);
  });

  test("pistes de bruitages identiques à celles du mixage serveur", async () => {
    const catalogue = lireBruitages();
    const r = await preparerRenduWeb(lecteur, catalogue);
    const duree = (n: string) => Object.values(catalogue).find((b) => b.nature === n)?.duree;
    const attendu = pistesBruitages(reperesBruitages(r.film, 30, { durees: { whoosh: duree("whoosh"), montee: duree("montee") } }), catalogue);
    expect(r.pistes).toEqual(attendu);
    expect(r.pistes.length).toBeGreaterThan(0);
  });

  test("sans catalogue ou sans bruitages : aucune piste", async () => {
    expect((await preparerRenduWeb(lecteur, null)).pistes).toEqual([]);
    const sans = { texte: async (c: string) => (c === "storyboard.json" ? JSON.stringify({ ...STORYBOARD, bruitages: false }) : FICHIERS[c] ?? null) };
    expect((await preparerRenduWeb(sans, lireBruitages())).pistes).toEqual([]);
  });

  test("liste des fichiers à charger : polices, logo, voix, vidéo, sans doublon", async () => {
    const r = await preparerRenduWeb(lecteur, null);
    expect([...r.fichiers].sort()).toEqual(["logo.png", "polices/f.woff2", "videos/visite.mp4", "voix/01.wav"]);
    expect(fichiersDuFilm(r.film)).toEqual(r.fichiers);
  });

  test("storyboard absent ou chemin qui sort du film : erreur en clair", async () => {
    await expect(preparerRenduWeb({ texte: async () => null }, null)).rejects.toThrow(/storyboard\.json introuvable/);
    const sortant = { ...STORYBOARD, scenes: [{ ...STORYBOARD.scenes[0], voix: { texte: "x", fichier: "../autre/voix.wav", duree: 1 } }, STORYBOARD.scenes[3]] };
    const l = { texte: async (c: string) => (c === "storyboard.json" ? JSON.stringify(sortant) : null) };
    await expect(preparerRenduWeb(l, null)).rejects.toThrow(/sort du dossier du film/);
  });

  test("code de scène libre manquant : erreur, comme au rendu serveur", async () => {
    const l = { texte: async (c: string) => (c === "libres/02-demo.tsx" ? null : FICHIERS[c] ?? null) };
    await expect(preparerRenduWeb(l, null)).rejects.toThrow(/libres\/02-demo\.tsx/);
  });
});

describe("filmAvecSon", () => {
  test("piste audio seulement si le film a du son (comme le rendu serveur)", async () => {
    const { filmAvecSon } = await import("../src/film/preparation");
    const muet = preparerFilm({ ...STORYBOARD, bruitages: false, scenes: [STORYBOARD.scenes[2], STORYBOARD.scenes[3]] }).film;
    expect(filmAvecSon(muet, [])).toBe(false);
    expect(filmAvecSon(muet, [{ fichier: "w.wav", image: 3, volume: 1 }])).toBe(true);
    expect(filmAvecSon(preparerFilm(STORYBOARD).film, [])).toBe(true);
    expect(filmAvecSon({ ...muet, musique: { chemin: "musique.mp3", credit: "x" } } as never, [])).toBe(true);
    expect(filmAvecSon({ ...muet, scenes: [{ type: "facecam", fichier: "facecam/p.mp4" }] } as never, [])).toBe(true);
  });
});
