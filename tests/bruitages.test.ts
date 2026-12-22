import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOSSIER_BRUITAGES, lireBruitages } from "../src/bruitages";
import { reperesBruitages } from "../src/film/reperes-sfx";
import { reperesTransitions } from "../src/film/raccord";
import { TRANSITION_IMAGES, type Film } from "../src/film/schema";
import { choisirSons, commandeMixage, mixerBruitages } from "../src/rendu/sfx";

const voix = { texte: "" };
// Films de test : seule la forme des scènes compte pour les repères (pas de parsing zod).
const f = (scenes: object[]) => ({ scenes }) as unknown as Pick<Film, "scenes">;
const ouverture = { type: "ouverture", nom: "X", duree: 3 };
const site = (extra = {}) => ({ type: "site", titre: "T", capture: "a.png", defilement: 0, etiquettes: ["a", "b"], duree: 5, ...extra });
const fin = { type: "fin", marque: "M", phrase: "p", cta: "c", duree: 3 };

describe("catalogue", () => {
  test("le catalogue du dépôt est valide et couvre les 5 natures", () => {
    const c = lireBruitages();
    expect(new Set(Object.values(c).map((b) => b.nature))).toEqual(new Set(["whoosh", "impact", "clic", "pop", "montee"]));
    expect(Object.values(c).filter((b) => b.nature === "whoosh").length).toBeGreaterThanOrEqual(2);
  });
  test("refuse un nom en majuscules, une licence autre que CC0, une nature inconnue", () => {
    const ok = { titre: "t", fichier: "a.wav", nature: "pop", licence: "CC0", source: "synthese", duree: 0.2 };
    expect(() => lireBruitages({ Pop: ok })).toThrow(/minuscules/);
    expect(() => lireBruitages({ pop: { ...ok, licence: "CC BY" } })).toThrow();
    expect(() => lireBruitages({ pop: { ...ok, nature: "boum" } })).toThrow();
    expect(lireBruitages({ pop: ok }).pop.duree).toBe(0.2);
  });
  test("les fichiers de la banque sont présents (bun scripts/bruitages.ts)", () => {
    for (const b of Object.values(lireBruitages())) expect(existsSync(join(DOSSIER_BRUITAGES, b.fichier))).toBe(true);
  });
});

describe("repères", () => {
  test("un whoosh par transition, centré sur la coupe", () => {
    const film = f([ouverture, site(), fin]);
    const coupes = reperesTransitions(film, 30);
    const w = reperesBruitages(film, 30).filter((r) => r.nature === "whoosh");
    expect(w.length).toBe(2);
    w.forEach((r, k) => expect(r.image).toBe(Math.round(coupes[k].image - 10.5))); // 0,7 s / 2 = 10,5 images
  });
  test("la durée réelle du son décale le whoosh", () => {
    const film = f([ouverture, site()]);
    const [w] = reperesBruitages(film, 30, { durees: { whoosh: 1 } }).filter((r) => r.nature === "whoosh");
    expect(w.image).toBe(reperesTransitions(film, 30)[0].image - 15);
  });
  test("rideau plus fort que les autres transitions", () => {
    const r = reperesBruitages(f([ouverture, site(), fin]), 30).filter((x) => x.nature === "whoosh");
    expect(r[1].volume).toBeGreaterThan(r[0].volume); // site -> fin = rideau ; ouverture -> site = zoom
  });
  test("pop à chaque étiquette d'une scène site", () => {
    const film = f([ouverture, site()]);
    const debut = Math.round(3 * 30) - TRANSITION_IMAGES;
    const pops = reperesBruitages(film, 30).filter((r) => r.nature === "pop").map((r) => r.image);
    expect(pops).toEqual([debut + Math.round(1.1 * 30), debut + Math.round(1.85 * 30)]);
  });
  test("pop pour les cartes d'une scène sections et les points", () => {
    const sections = { type: "sections", titre: "t", cartes: [{}, {}, {}], duree: 4 };
    const points = { type: "points", points: [{ titre: "a", detail: "b c" }, { titre: "d", detail: "e" }], duree: 4 };
    const r = reperesBruitages(f([sections, points]), 30).filter((x) => x.nature === "pop");
    expect(r.length).toBe(5);
  });
  test("impact sur la scène chiffre, montée qui finit au début de la scène fin", () => {
    const chiffre = { type: "chiffre", valeur: "12", legende: "x", duree: 5 };
    const film = f([ouverture, chiffre, fin]);
    const r = reperesBruitages(film, 30);
    const debutChiffre = 3 * 30 - TRANSITION_IMAGES;
    expect(r.find((x) => x.nature === "impact")!.image).toBe(debutChiffre + Math.round(1.25 * 30));
    const debutFin = debutChiffre + 5 * 30 - TRANSITION_IMAGES;
    expect(r.find((x) => x.nature === "montee")!.image).toBe(debutFin - Math.round(1.6 * 30));
  });
  test("réglage « aucun » : plus aucun son pour la scène, whoosh d'entrée compris", () => {
    const r = reperesBruitages(f([ouverture, site({ sfx: "aucun" }), fin]), 30);
    expect(r.filter((x) => x.nature === "pop").length).toBe(0);
    expect(r.filter((x) => x.nature === "whoosh").length).toBe(1); // seule l'entrée dans la fin
  });
  test("réglage en tableau : remplace les sons internes, garde le whoosh d'entrée", () => {
    const film = f([ouverture, site({ sfx: [{ t: 2, nature: "impact" }] })]);
    const r = reperesBruitages(film, 30);
    expect(r.filter((x) => x.nature === "pop").length).toBe(0);
    expect(r.filter((x) => x.nature === "whoosh").length).toBe(1);
    expect(r.find((x) => x.nature === "impact")!.image).toBe(3 * 30 - TRANSITION_IMAGES + 60);
  });
  test("clics d'une scène libre", () => {
    const film = f([ouverture, { type: "site", titre: "t", capture: "a", defilement: 0, etiquettes: [], duree: 5 }]);
    const r = reperesBruitages(film, 30, { clics: [{ scene: 1, t: 2 }] });
    expect(r.find((x) => x.nature === "clic")!.image).toBe(3 * 30 - TRANSITION_IMAGES + 60);
  });
  test("jamais deux sons à moins de 0,25 s, le plus marquant reste, triés par image", () => {
    const film = f([ouverture, site({ etiquettes: [] }), fin]);
    const proches = reperesBruitages(film, 30, { clics: [{ scene: 1, t: 2 }, { scene: 1, t: 2.1 }, { scene: 1, t: 2.2 }] });
    const clics = proches.filter((x) => x.nature === "clic");
    expect(clics.length).toBe(1);
    for (let i = 1; i < proches.length; i++) {
      expect(proches[i].image).toBeGreaterThanOrEqual(proches[i - 1].image);
      expect(proches[i].image - proches[i - 1].image).toBeGreaterThanOrEqual(8);
    }
    // un clic collé à un impact : l'impact gagne
    const chiffre = { type: "chiffre", valeur: "1", legende: "x", duree: 3 };
    const r = reperesBruitages(f([ouverture, chiffre]), 30, { clics: [{ scene: 1, t: 1.3 }] });
    expect(r.map((x) => x.nature)).toContain("impact");
    expect(r.map((x) => x.nature)).not.toContain("clic");
  });
  test("un film d'une seule scène : aucun repère", () => {
    expect(reperesBruitages(f([ouverture]), 30)).toEqual([]);
  });
});

describe("commande ffmpeg (pure)", () => {
  const sons = [
    { fichier: "/b/whoosh-1.wav", image: 30, volume: 0.5 },
    { fichier: "/b/pop.wav", image: 45, volume: 0.35 },
  ];
  test("avec audio : adelay en ms, volumes, amix sans normalisation, vidéo copiée", () => {
    const c = commandeMixage({ mp4: "in.mp4", sortie: "out.mp4", sons, fps: 30, avecAudio: true, duree: 4 });
    const fc = c[c.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[1:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=1000|1000,volume=0.500[s0]");
    expect(fc).toContain("adelay=1500|1500,volume=0.350[s1]");
    expect(fc).toContain("[0:a]aformat");
    expect(fc).toContain("amix=inputs=3:duration=first:normalize=0");
    expect(c).toContain("copy");
    expect(c.at(-1)).toBe("out.mp4");
  });
  test("sans audio : un silence de la durée du film sert de base", () => {
    const c = commandeMixage({ mp4: "in.mp4", sortie: "out.mp4", sons, fps: 30, avecAudio: false, duree: 4 });
    expect(c.join(" ")).toContain("-t 4.000 -i anullsrc");
    const fc = c[c.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[1:a]aformat"); // base = silence
    expect(fc).toContain("[2:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=1000|1000");
  });
  test("les variantes d'une nature tournent", () => {
    const cat = lireBruitages();
    const s = choisirSons(Array.from({ length: 4 }, (_, i) => ({ image: i * 30, nature: "whoosh" as const, volume: 0.5 })), cat, "/b");
    const noms = s.map((x) => x.fichier);
    expect(new Set(noms).size).toBeGreaterThan(1);
    expect(noms[0]).toBe(noms[Object.values(cat).filter((b) => b.nature === "whoosh").length]);
  });
});

describe("mixage réel", () => {
  const tmp = mkdtempSync(join(tmpdir(), "mixage-"));
  const ff = (args: string[]) => { const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...args]); expect(r.exitCode).toBe(0); };
  const sonde = (p: string) => {
    const r = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", p]).stdout.toString());
    return { audio: r.streams.some((s: { codec_type: string }) => s.codec_type === "audio"), duree: Number(r.format.duration) };
  };
  const reperes = [{ image: 15, nature: "whoosh" as const, volume: 0.5 }, { image: 60, nature: "pop" as const, volume: 0.4 }];
  const cat = lireBruitages();

  test("MP4 avec audio : durée inchangée, piste audio présente, son ajouté", () => {
    const src = join(tmp, "avec.mp4"), out = join(tmp, "avec-sfx.mp4");
    ff(["-f", "lavfi", "-i", "testsrc=d=3:s=160x90:r=30", "-f", "lavfi", "-i", "sine=f=220:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", src]);
    mixerBruitages(src, reperes, cat, out);
    const [a, b] = [sonde(src), sonde(out)];
    expect(b.audio).toBe(true);
    expect(Math.abs(b.duree - a.duree)).toBeLessThan(0.1);
    // le mix diffère de l'original : le volume moyen change
    const vol = (p: string) => Bun.spawnSync(["ffmpeg", "-nostats", "-i", p, "-af", "volumedetect", "-f", "null", "-"], { stderr: "pipe" }).stderr.toString().match(/mean_volume: (-?[\d.]+)/)![1];
    expect(vol(out)).not.toBe(vol(src));
  });
  test("MP4 sans audio : une piste est créée avec les seuls bruitages", () => {
    const src = join(tmp, "muet.mp4"), out = join(tmp, "muet-sfx.mp4");
    ff(["-f", "lavfi", "-i", "testsrc=d=3:s=160x90:r=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", src]);
    expect(sonde(src).audio).toBe(false);
    mixerBruitages(src, reperes, cat, out);
    const b = sonde(out);
    expect(b.audio).toBe(true);
    expect(Math.abs(b.duree - sonde(src).duree)).toBeLessThan(0.1);
  });
  test("sans repère : copie à l'identique", () => {
    const src = join(tmp, "muet.mp4"), out = join(tmp, "copie.mp4");
    mixerBruitages(src, [], cat, out);
    expect(sonde(out).audio).toBe(false);
  });
});

describe("pistes de bruitage pour la composition (rendu web, lot W1)", () => {
  test("mêmes sons, mêmes instants et mêmes volumes que le mixage ffmpeg, noms du catalogue sans dossier", async () => {
    const { pistesBruitages } = await import("../src/film/reperes-sfx");
    const cat = lireBruitages();
    const reperes = reperesBruitages(f([ouverture, site(), fin]));
    const pistes = pistesBruitages(reperes, cat);
    const sons = choisirSons(reperes, cat, "/b");
    expect(pistes.map((p) => `/b/${p.fichier}`)).toEqual(sons.map((s) => s.fichier));
    expect(pistes.map((p) => [p.image, p.volume])).toEqual(sons.map((s) => [s.image, s.volume]));
    expect(pistes.every((p) => !p.fichier.includes("/"))).toBe(true);
  });
});
