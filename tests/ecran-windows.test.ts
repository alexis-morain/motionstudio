// Lot 0.6 : enregistrement de l'écran sous Windows, orchestration avec de faux filmeur et souris (aucun écran réel).
import { describe, expect, test } from "bun:test";
import { enregistrerEcranApp, type DepsEcran } from "../app/principal/ecran";
import { lireClicsEcran } from "../src/zoom/clics-ecran";

function faux(o: { webm?: Uint8Array; souris?: "ok" | "refusee"; echecFilmer?: boolean } = {}) {
  let t = 100; // horloge qui ne démarre pas à zéro : seul l'écart depuis le début de l'enregistrement compte
  const ecrits = new Map<string, Uint8Array | string>();
  const evenements: string[] = [];
  let surClic: (x: number, y: number) => void = () => {};
  const deps: DepsEcran = {
    maintenant: () => t,
    ecranEnPoints: () => ({ largeur: 1280, hauteur: 720 }),
    ecrire: (c, v) => { ecrits.set(c, v); },
    noter: (m) => evenements.push(m),
    souris: {
      demarrer: (_d, c) => { if (o.souris === "refusee") throw new Error("module natif absent"); surClic = c; evenements.push("souris démarrée"); },
      arreter: () => { evenements.push("souris arrêtée"); },
    },
    filmer: async (_s, auDemarrage) => {
      t += 0.8; // délai de préparation avant que MediaRecorder démarre : ne compte pas dans les temps des clics
      auDemarrage();
      t += 2; surClic(640, 360);
      t += 1; surClic(320, 180);
      if (o.echecFilmer) throw new Error("écran refusé");
      return o.webm ?? new Uint8Array([1, 2, 3]);
    },
  };
  return { deps, ecrits, evenements };
}

const demande = { secondes: 5, video: "/F/demo/videos/.ecran-1.webm", clics: "/F/demo/videos/.ecran-1.clics.jsonl" };

describe("enregistrement de l'écran par l'app (Windows)", () => {
  test("vidéo et journal écrits ; les temps des clics partent du début réel de l'enregistrement", async () => {
    const { deps, ecrits } = faux();
    expect(await enregistrerEcranApp(deps, demande)).toEqual({ video: demande.video, clics: demande.clics });
    expect(ecrits.get(demande.video)).toEqual(new Uint8Array([1, 2, 3]));
    const j = lireClicsEcran(String(ecrits.get(demande.clics)), { enregistrement: { largeur: 1440, hauteur: 810 } });
    expect(j.clics).toEqual([{ t: 2, x: 720, y: 405 }, { t: 3, x: 360, y: 203 }]);
  });
  test("souris impossible à écouter : la vidéo est gardée, sans journal, et on le dit", async () => {
    const { deps, ecrits, evenements } = faux({ souris: "refusee" });
    expect(await enregistrerEcranApp(deps, demande)).toEqual({ video: demande.video, clics: null });
    expect(ecrits.has(demande.clics)).toBe(false);
    expect(evenements.some((e) => /clics non journalisés : module natif absent/.test(e))).toBe(true);
  });
  test("échec du filmeur : la souris est arrêtée, rien n'est écrit", async () => {
    const { deps, ecrits, evenements } = faux({ echecFilmer: true });
    await expect(enregistrerEcranApp(deps, demande)).rejects.toThrow(/écran refusé/);
    expect(evenements).toContain("souris arrêtée");
    expect(ecrits.size).toBe(0);
  });
  test("enregistrement vide : refusé avec une raison claire", async () => {
    const { deps, ecrits } = faux({ webm: new Uint8Array(0) });
    await expect(enregistrerEcranApp(deps, demande)).rejects.toThrow(/vide/);
    expect(ecrits.size).toBe(0);
  });
});

describe("moteur : enregistrement de l'écran par l'app (pont), faux pont local", () => {
  test("l'app écrit WebM et journal, le moteur convertit en MP4 à images clés serrées et écrit le zoom", async () => {
    const { enregistrerEcranParApp } = await import("../src/etude/enregistrer");
    const { mkdtempSync, existsSync, readFileSync, writeFileSync, mkdirSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const films = mkdtempSync(join(tmpdir(), "ms-ecran-films-"));
    const dossier = join(films, "demo");
    mkdirSync(join(dossier, "videos"), { recursive: true });
    const vus: { film: string; nom: string; secondes: number; jeton: string | null }[] = [];
    const pont = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
      const c = await req.json() as { film: string; nom: string; secondes: number };
      vus.push({ ...c, jeton: req.headers.get("x-ms-bureau") });
      const video = join(films, c.film, "videos", `.${c.nom}.webm`);
      const clics = join(films, c.film, "videos", `.${c.nom}.clics.jsonl`);
      // L'app filme un écran de 1280 × 720 points (ici : un motif de test, 2 s, 30 i/s).
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=2", "-c:v", "libvpx", "-b:v", "1M", video]);
      writeFileSync(clics, '{"ecran":{"largeur":1280,"hauteur":720}}\n{"t":0.500,"x":640.0,"y":360.0,"clic":true}\n');
      return Response.json({ video, clics });
    } });
    try {
      const rel = await enregistrerEcranParApp(dossier, 2, "ecran-test", { MS_BUREAU: `http://127.0.0.1:${pont.port}`, MS_BUREAU_JETON: "jeton-du-pont" });
      expect(rel).toBe("videos/ecran-test.mp4");
      expect(vus).toEqual([{ film: "demo", nom: "ecran-test", secondes: 2, jeton: "jeton-du-pont" }]);
      expect(existsSync(join(dossier, "videos", "ecran-test.mp4"))).toBe(true);
      expect(existsSync(join(dossier, "videos", ".ecran-test.webm"))).toBe(false); // fichiers de travail retirés
      expect(existsSync(join(dossier, "videos", ".ecran-test.clics.jsonl"))).toBe(false);
      const j = JSON.parse(readFileSync(join(dossier, "videos", "ecran-test.clics.json"), "utf8"));
      expect(j).toEqual({ largeur: 1440, hauteur: 810, clics: [{ t: 0.5, x: 720, y: 405 }] });
      // Images clés serrées (-g 15) : au plus 0,5 s entre deux images clés (nécessaire à la scène vidéo).
      const cles = Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-show_entries", "frame=pts_time", "-of", "csv=p=0", join(dossier, "videos", "ecran-test.mp4")]).stdout.toString().trim().split("\n").map((l) => parseFloat(l));
      expect(cles.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < cles.length; i++) expect(cles[i] - cles[i - 1]).toBeLessThanOrEqual(0.51);
    } finally { pont.stop(true); }
    // Deux encodages ffmpeg en synchrone (WebM libvpx, puis MP4 libx264) : 1 s ici, plus de 5 s sur un runner Windows
    // chargé (22/12). Au délai par défaut de bun test (5 s), Bun tuait le ffprobe en cours et le journal des clics sortait faux.
  }, 60_000);
  test("hors de l'app de bureau, ou app qui refuse : message clair", async () => {
    const { enregistrerEcranParApp } = await import("../src/etude/enregistrer");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dossier = join(mkdtempSync(join(tmpdir(), "ms-ecran-films-")), "demo");
    await expect(enregistrerEcranParApp(dossier, 2, "x", {})).rejects.toThrow(/app de bureau/);
    const refus = (async () => new Response(JSON.stringify({ erreur: "autorisation refusée" }), { status: 500 })) as unknown as typeof fetch;
    await expect(enregistrerEcranParApp(dossier, 2, "x", { MS_BUREAU: "http://127.0.0.1:1" }, refus)).rejects.toThrow(/autorisation refusée/);
  });
});
