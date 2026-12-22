import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DUREE_MIN_MOT, estGarde, hesitations, lireSilences, planDeCoupe, recalerSurCarte, versSortie, versSource, type Carte } from "../src/facecam/coupes";
import { importerPrise, lireSonde, sonder } from "../src/facecam/import";
import { choisirReperes } from "../src/facecam/mots-cles";
import { commandeMontage, monterPrise } from "../src/facecam/montage";
import type { Mot } from "../src/voix/mots";

const m = (texte: string, debut: number, fin: number): Mot => ({ texte, debut, fin });

describe("silencedetect", () => {
  test("lit début et fin des silences", () => {
    const sortie = `[silencedetect @ 0x1] silence_start: 1.5\n[silencedetect @ 0x1] silence_end: 3.25 | silence_duration: 1.75\n[silencedetect @ 0x1] silence_start: 5.1`;
    expect(lireSilences(sortie, 6)).toEqual([{ debut: 1.5, fin: 3.25 }, { debut: 5.1, fin: 6 }]);
  });
  test("sortie sans silence", () => expect(lireSilences("rien", 4)).toEqual([]));
});

describe("hésitations", () => {
  test("tics et répétitions immédiates", () => {
    const mots = [m("Alors", 0, 0.3), m("euh", 0.4, 0.6), m("on", 0.7, 0.8), m("on", 0.9, 1), m("commence.", 1.1, 1.6), m("Ben", 1.7, 1.9)];
    expect(hesitations(mots)).toEqual([1, 2, 5]);
  });
  test("« Eu, » transcrit par whisper est une hésitation ; « j'ai eu » n'en est pas une", () => {
    const mots = [m("Bonjour,", 0, 0.9), m("Eu,", 0.9, 1.3), m("j'ai", 1.4, 1.6), m("eu", 1.6, 1.8), m("raison.", 1.8, 2.2)];
    expect(hesitations(mots)).toEqual([1]);
  });
});

const carteTest = (): Carte =>
  planDeCoupe([m("a", 0, 1), m("b", 4, 5)], [{ debut: 1, fin: 4 }], 5.5);

describe("plan de coupe et carte", () => {
  test("silence coupé avec marges de 0,08 s", () => {
    const c = carteTest();
    expect(c.segments.map((s) => s.source)).toEqual([{ debut: 0, fin: 1.08 }, { debut: 3.92, fin: 5.5 }]);
    expect(c.segments[1].sortie).toBe(1.08);
    expect(c.duree).toBeCloseTo(2.66, 3);
  });
  test("silence court gardé", () => {
    const c = planDeCoupe([], [{ debut: 1, fin: 1.3 }], 3);
    expect(c.segments).toHaveLength(1);
    expect(c.duree).toBe(3);
  });
  test("source -> sortie et inverse", () => {
    const c = carteTest();
    expect(versSortie(c, 0.5)).toBe(0.5);
    expect(versSortie(c, 4)).toBeCloseTo(1.16, 3);
    expect(versSortie(c, 2)).toBe(1.08); // instant coupé : début du segment suivant
    expect(versSource(c, 1.16)).toBeCloseTo(4, 3);
    expect(versSource(c, 0.3)).toBe(0.3);
    expect(versSource(c, 99)).toBe(5.5);
    expect(estGarde(c, 2)).toBe(false);
    expect(estGarde(c, 4)).toBe(true);
  });
  test("aller-retour sur les instants gardés", () => {
    const c = carteTest();
    for (const t of [0.2, 1, 3.95, 4.5, 5.4]) expect(versSource(c, versSortie(c, t))).toBeCloseTo(t, 2);
  });
  test("hésitation retirée sans mordre sur la marge des voisins", () => {
    const mots = [m("Alors", 0, 0.5), m("euh", 0.55, 1.2), m("voici", 1.25, 1.8)];
    const c = planDeCoupe(mots, [], 2);
    expect(c.segments).toHaveLength(2);
    expect(c.segments[0].source.fin).toBeCloseTo(0.58, 3);
    expect(c.segments[1].source.debut).toBeCloseTo(1.17, 3);
  });
  test("plan vide si tout est silence", () => {
    expect(planDeCoupe([], [{ debut: 0, fin: 3 }], 3).segments).toEqual([]);
  });
});

describe("mots recalés sur la carte", () => {
  test("suivent les coupes, les hésitations disparaissent", () => {
    const mots = [m("Bonjour", 0, 1), m("euh", 1.2, 1.9), m("voilà", 4, 5)];
    const c = planDeCoupe(mots, [{ debut: 1, fin: 4 }], 5.5);
    const r = recalerSurCarte(mots, c);
    expect(r.map((x) => x.texte)).toEqual(["Bonjour", "voilà"]);
    expect(r[0]).toEqual(m("Bonjour", 0, 1));
    expect(r[1].debut).toBeCloseTo(1.16, 3);
    expect(r[1].fin).toBeCloseTo(2.16, 3);
  });
  test("un mot que whisper date dans un silence coupé est gardé, posé au bord de la coupe", () => {
    // Prise réelle : « Radar. C'est un » daté de 3,2 à 5,1 s alors que le silence va de 3,3 à 5,0 s.
    const mots = [m("SaaS", 2.8, 3.2), m("Radar.", 3.23, 4.12), m("C'est", 4.12, 4.59), m("un", 4.59, 5.06), m("annuaire", 5.06, 5.56)];
    const c = planDeCoupe(mots, [{ debut: 3.33, fin: 4.96 }], 6);
    const r = recalerSurCarte(mots, c);
    expect(r.map((x) => x.texte)).toEqual(["SaaS", "Radar.", "C'est", "un", "annuaire"]);
    for (let i = 1; i < r.length; i++) expect(r[i].debut).toBeGreaterThanOrEqual(r[i - 1].debut);
    expect(r.every((x) => x.fin <= c.duree && x.fin >= x.debut)).toBe(true);
  });
  test("un mot ramené au bord d'une coupe garde une durée minimale, sans chevauchement ni dépassement", () => {
    const mots = [m("SaaS", 2.8, 3.2), m("Radar.", 3.23, 4.12), m("C'est", 4.12, 4.59), m("un", 4.59, 5.06), m("annuaire", 5.06, 5.56)];
    const c = planDeCoupe(mots, [{ debut: 3.33, fin: 4.96 }], 6);
    const r = recalerSurCarte(mots, c);
    for (const x of r) expect(x.fin - x.debut).toBeGreaterThanOrEqual(DUREE_MIN_MOT - 1e-9);
    for (let i = 1; i < r.length; i++) expect(r[i].debut).toBeGreaterThanOrEqual(r[i - 1].fin - 1e-9);
    expect(r[0].debut).toBeGreaterThanOrEqual(0);
    expect(r.at(-1)!.fin).toBeLessThanOrEqual(c.duree);
    // Les mots bien datés et loin des coupes ne bougent pas.
    expect(r[0]).toEqual(m("SaaS", 2.8, 3.2));
  });
  test("des mots datés dans le silence final se partagent la fin du film", () => {
    const mots = [m("Merci", 0.2, 0.9), m("à", 0.95, 1.0), m("tous", 2.5, 2.9), m("vraiment", 2.9, 3.4)];
    const c = planDeCoupe(mots, [{ debut: 1.0, fin: 3.5 }], 3.5);
    const r = recalerSurCarte(mots, c);
    expect(r).toHaveLength(4);
    for (const x of r) expect(x.fin - x.debut).toBeGreaterThan(0);
    for (let i = 1; i < r.length; i++) expect(r[i].debut).toBeGreaterThanOrEqual(r[i - 1].fin - 1e-9);
    expect(r.at(-1)!.fin).toBeLessThanOrEqual(c.duree);
  });
});

describe("commande ffmpeg", () => {
  test("un trim, un atrim et des fondus de 15 ms par segment", () => {
    const args = commandeMontage("in.mp4", carteTest(), "out.mp4");
    const f = args[args.indexOf("-filter_complex") + 1];
    expect(f).toContain("[0:v]trim=start=0.000:end=1.080");
    expect(f).toContain("[0:a]atrim=start=3.920:end=5.500");
    expect(f).toContain("afade=t=in:d=0.015");
    expect(f).toContain("afade=t=out:st=1.065:d=0.015");
    expect(f).toContain("concat=n=2:v=1:a=1[v][a]");
    expect(args.at(-1)).toBe("out.mp4");
  });
  test("sans audio", () => {
    const f = commandeMontage("in.mp4", carteTest(), "o.mp4", { aAudio: false }).join(" ");
    expect(f).not.toContain("atrim");
    expect(f).toContain("a=0[v]");
  });
  test("plan vide refusé", () => {
    expect(() => commandeMontage("i", { duree: 0, dureeSource: 1, fondu: 0.015, segments: [] }, "o")).toThrow();
  });
});

describe("mots-clés et inserts", () => {
  const mots = [
    m("Bonjour,", 0, 0.5), m("je", 0.6, 0.7), m("suis", 0.8, 0.9), m("Alexis", 1, 1.4),
    m("et", 1.5, 1.6), m("SaaS", 1.7, 2), m("Radar", 2, 2.3), m("compte", 2.4, 2.6), m("12000", 2.7, 3.2),
    m("outils.", 3.3, 3.8), m("Cliquez", 4.5, 5), m("ici", 5.1, 5.3), m("sur", 5.4, 5.5), m("le", 5.6, 5.7), m("tableau", 5.8, 6.3),
    m("Radar", 9, 9.4),
  ];
  const r = choisirReperes(mots, { brief: "annuaire Radar" });
  test("nombre, nom propre et mot du brief, espacés d'au moins 4 s", () => {
    const cles = r.filter((x) => x.type === "mot-cle");
    // « Radar » (nom propre + brief, score 4) l'emporte sur « 12000 » (3) à moins de 4 s, puis revient à 9 s.
    expect(cles.map((x) => x.mot)).toEqual(["Radar", "Radar"]);
    for (let i = 1; i < cles.length; i++) expect(cles[i].t - cles[i - 1].t).toBeGreaterThanOrEqual(4);
  });
  test("pas de nom propre en début de phrase", () => {
    expect(r.some((x) => x.mot === "Bonjour")).toBe(false);
  });
  test("inserts sur les mots d'action ou de page, 5 s d'écart", () => {
    const ins = r.filter((x) => x.type === "insert");
    expect(ins.map((x) => x.mot)).toEqual(["Cliquez"]);
  });
  test("trié par temps", () => {
    expect(r.map((x) => x.t)).toEqual([...r.map((x) => x.t)].sort((a, b) => a - b));
  });
});

describe("sonde", () => {
  test("lit ffprobe", () => {
    expect(lireSonde({ streams: [{ codec_type: "video", width: 1080, height: 1920 }, { codec_type: "audio" }], format: { duration: "12.5" } })).toEqual({
      duree: 12.5, largeur: 1080, hauteur: 1920, aAudio: true, aVideo: true,
    });
  });
});

describe("intégration : prise synthétique", () => {
  const racine = "/private/tmp/ms-facecam-test";
  const film = join(racine, "film");
  test("silences retirés, durée réduite comme prévu", () => {
    rmSync(racine, { recursive: true, force: true });
    mkdirSync(film, { recursive: true });
    const sh = (a: string[]) => {
      const p = Bun.spawnSync(a);
      if (p.exitCode !== 0) throw new Error(`${a[0]} : ${p.stderr.toString().slice(0, 300)}`);
    };
    sh(["say", "-v", "Thomas", "-o", join(racine, "a.aiff"), "Bonjour, voici notre nouvel outil."]);
    sh(["say", "-v", "Thomas", "-o", join(racine, "b.aiff"), "Il fait gagner beaucoup de temps."]);
    const src = join(racine, "source.mp4");
    sh([
      "ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x336699:s=320x240:r=25",
      "-i", join(racine, "a.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
      "-i", join(racine, "b.aiff"), "-f", "lavfi", "-t", "2", "-i", "anullsrc=r=22050:cl=mono",
      "-filter_complex", "[1:a]aresample=22050,aformat=channel_layouts=mono[a];[3:a]aresample=22050,aformat=channel_layouts=mono[b];[a][2:a][b][4:a]concat=n=4:v=0:a=1[s]",
      "-map", "0:v", "-map", "[s]", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", src,
    ]);
    const duree = sonder(src).duree;
    const prise = importerPrise(film, src);
    expect(prise.aAudio).toBe(true);
    expect(prise.silences.length).toBeGreaterThanOrEqual(2);
    expect(prise.mots.length).toBeGreaterThan(3);
    const res = monterPrise(film);
    expect(existsSync(join(film, "facecam", "prise-montee.mp4"))).toBe(true);
    const attendu = res.carte.segments.reduce((s, x) => s + x.source.fin - x.source.debut, 0);
    expect(res.duree).toBeCloseTo(attendu, 2);
    expect(res.duree).toBeLessThan(duree - 2.5);
    const reelle = sonder(res.fichier).duree;
    expect(Math.abs(reelle - res.duree)).toBeLessThan(0.15);
    const carte = JSON.parse(readFileSync(join(film, "facecam", "carte.json"), "utf8"));
    expect(carte.carte.segments.length).toBeGreaterThanOrEqual(2);
    expect(carte.mots.length).toBeGreaterThan(3);
    rmSync(racine, { recursive: true, force: true });
  }, 120_000);
});

describe("amorce de whisper : le vocabulaire du film", () => {
  test("les arguments de whisper portent l'amorce quand il y en a une", async () => {
    const { argsWhisper } = await import("../src/voix/mots");
    expect(argsWhisper("m.bin", "v.wav", "fr", "base")).toEqual(["-m", "m.bin", "-f", "v.wav", "-l", "fr", "-ml", "1", "-sow", "-oj", "-of", "base"]);
    expect(argsWhisper("m.bin", "v.wav", "fr", "base", "SaaS Radar")).toEqual(["-m", "m.bin", "-f", "v.wav", "-l", "fr", "-ml", "1", "-sow", "-oj", "-of", "base", "--prompt", "SaaS Radar"]);
  });
  test("l'amorce reprend le nom et le titre de l'étude, sans doublon ni longueur excessive (whisper entend « SAS » sans elle)", async () => {
    const { amorceDuFilm } = await import("../src/facecam/import");
    expect(amorceDuFilm({ titre: "SaaS Radar", h1: "Annuaire des meilleurs outils SaaS" })).toBe("SaaS Radar. Annuaire des meilleurs outils SaaS.");
    expect(amorceDuFilm({ titre: "SaaS Radar", h1: "SaaS Radar" })).toBe("SaaS Radar.");
    expect(amorceDuFilm({})).toBe("");
    expect(amorceDuFilm({ titre: "x".repeat(400) }).length).toBeLessThanOrEqual(200);
  });
});
