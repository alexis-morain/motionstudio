// Protocole du rendu isolé du studio web (retour du checker) : seuls les messages attendus passent, réduits ; CSP du
// cadre sans connexion ni origine.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { origineDuCadre, delaiGlobalMs, lireDuRendu, lireVersRendu, politiqueRenduIsole, tirerJeton, videoPlausible } from "../src/web/protocole-rendu";

describe("protocole du rendu isolé", () => {
  test("demande de rendu : textes en chaînes, fichiers en tampons, qualité connue", () => {
    const ok = { ms: "rendre", demande: { jeton: tirerJeton(), textes: { "storyboard.json": "{}" }, fichiers: { "a.png": new ArrayBuffer(2) }, bruitages: {}, catalogue: null, qualite: "1080p" } };
    expect(lireVersRendu(ok)?.demande.qualite).toBe("1080p");
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, fichiers: { "a.png": "pas un tampon" } } })).toBeNull();
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, qualite: "8k" } })).toBeNull();
    expect(lireVersRendu({ ms: "autre" })).toBeNull();
  });

  test("réponses du cadre : réduites, erreur tronquée, rien d'autre", () => {
    expect(lireDuRendu({ ms: "pret", en_plus: 1 })).toEqual({ ms: "pret" });
    expect(lireDuRendu({ ms: "progres", etape: "rendu", progression: 4 })).toEqual({ ms: "progres", etape: "rendu", progression: 1 });
    expect((lireDuRendu({ ms: "erreur", erreur: "x".repeat(5000) }) as { erreur: string }).erreur.length).toBe(2000);
    expect(lireDuRendu({ ms: "fini", video: "pas un tampon", secondes: {} })).toBeNull();
    expect(lireDuRendu({ ms: "fini", jeton: "j", video: new ArrayBuffer(3), secondes: { rendu: 1, son: 2 }, son: null })?.ms).toBe("fini");
    expect(lireDuRendu({ ms: "fini", video: new ArrayBuffer(3), secondes: { rendu: 1, son: 2 } })).toBeNull();
    expect(lireDuRendu({ ms: "api", url: "/api/films" })).toBeNull();
  });

  test("lot W7 : demande d'images fixes (aperçu d'une scène libre) et réponse, validées et réduites", () => {
    const j = tirerJeton();
    const ok = { ms: "images", demande: { jeton: j, textes: { "storyboard.json": "{}" }, fichiers: { "a.png": new ArrayBuffer(2) }, images: [30, 90, 138] } };
    expect(lireVersRendu(ok)).toEqual(ok as never);
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, images: [] } })).toBeNull();
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, images: Array(13).fill(1) } })).toBeNull();
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, images: [-1] } })).toBeNull();
    expect(lireVersRendu({ ...ok, demande: { ...ok.demande, images: ["30"] } })).toBeNull();
    const png = new ArrayBuffer(8);
    expect(lireDuRendu({ ms: "images", jeton: j, images: [png], erreurs: ["x".repeat(5000)], plus: 1 })).toEqual({ ms: "images", jeton: j, images: [png], erreurs: ["x".repeat(2000)], lint: [] });
    expect(lireDuRendu({ ms: "images", jeton: j, images: ["pas un tampon"], erreurs: [] })).toBeNull();
    expect(lireDuRendu({ ms: "images", jeton: j, images: [], erreurs: "x" })).toBeNull();
    expect(lireDuRendu({ ms: "images", images: [], erreurs: [] })).toBeNull();
  });

  test("CSP du cadre : sans origine, sans connexion vers le studio", () => {
    const p = politiqueRenduIsole("http://127.0.0.1:4320");
    expect(p).toContain("sandbox allow-scripts allow-same-origin");
    expect(p).not.toContain("allow-popups");
    expect(p).not.toContain("allow-top-navigation");
    expect(p).toContain("connect-src http://127.0.0.1:4320/rendu/ blob: data:");
    expect(p).not.toMatch(/4320\/(api|media)/);
  });

  test("jeton du rendu : 48 caractères hexadécimaux, exigé dans la demande", () => {
    expect(tirerJeton()).toMatch(/^[0-9a-f]{48}$/);
    expect(tirerJeton()).not.toBe(tirerJeton());
    expect(lireVersRendu({ ms: "rendre", demande: { textes: {}, fichiers: {}, bruitages: {}, qualite: "1080p" } })).toBeNull();
  });

  test("vidéo plausible : ftyp puis moov ; 10 octets ou autre chose, refusés", async () => {
    const vrai = (await Bun.file(join(import.meta.dir, "../site/medias/hero-16x9.mp4")).exists())
      ? readFileSync(join(import.meta.dir, "../site/medias/hero-16x9.mp4")) : null;
    const d = (await import("node:fs")).mkdtempSync(join((await import("node:os")).tmpdir(), "ms-mp4-"));
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", join(d, "v.mp4")]);
    const mp4 = readFileSync(join(d, "v.mp4"));
    expect(videoPlausible(mp4.buffer.slice(mp4.byteOffset, mp4.byteOffset + mp4.byteLength))).toBe(true);
    if (vrai) expect(videoPlausible(vrai.buffer.slice(vrai.byteOffset, vrai.byteOffset + vrai.byteLength))).toBe(true);
    expect(videoPlausible(new Uint8Array(10).buffer)).toBe(false);
    const faux = new Uint8Array(4096); faux.set([0, 0, 0, 16, 102, 116, 121, 112], 0);
    expect(videoPlausible(faux.buffer)).toBe(false);
  });

  test("délais du rendu : 5 min au moins, 20 s par seconde de film", () => {
    expect(delaiGlobalMs(5)).toBe(300_000);
    expect(delaiGlobalMs(60)).toBe(1_200_000);
  });

  test("origine du cadre : toujours une autre que celle du studio", () => {
    expect(origineDuCadre({ protocol: "http:", hostname: "127.0.0.1", port: "4320" })).toBe("http://localhost:4320");
    expect(origineDuCadre({ protocol: "http:", hostname: "localhost", port: "4320" })).toBe("http://127.0.0.1:4320");
    expect(origineDuCadre({ protocol: "https:", hostname: "studio.motionstudio.fr", port: "" })).toBe("https://rendu.studio.motionstudio.fr");
    expect(origineDuCadre({ protocol: "https:", hostname: "rendu.x.fr", port: "" })).toBeNull();
  });
});
