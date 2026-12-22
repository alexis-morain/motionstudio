// Filigrane du forfait gratuit (lot 1.3) : couleurs prises dans la charte du film et toujours lisibles, place et
// taille dans chaque format, règles du contrôle de mise en page. Pur ; le rendu à l'image est dans
// tests/filigrane-rendu.test.ts.
import { describe, expect, test } from "bun:test";
import { contraste } from "../src/etude/couleurs";
import { couleursFiligrane, geometrieFiligrane, TEXTE_FILIGRANE } from "../src/film/filigrane-regles";
import { analyserFiligrane, decrireDefaut, zoneFiligrane } from "../src/film/mise-en-page";
import { boitePastille, controlerFiligrane, incrusterFiligrane } from "../src/rendu/filigrane";
import { boiteOpaque, ecartBoite, imagesDeControle, SEUIL_ECART, tirageSur } from "../src/film/filigrane-controle";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dimensions } from "../src/film/schema";

const CHARTES = [
  { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" },
  { fond: "#0b0b0f", texte: "#f5f5f5", accent: "#7c5cff" },
  { fond: "#ff5b2e", texte: "#ffffff", accent: "#111111" }, // fond vif, texte blanc peu contrasté
  { fond: "#777777", texte: "#888888", accent: "#00ff00" }, // charte sans contraste
  { fond: "#f4efe6", texte: "#3a2e22", accent: "#b5651d", surface: "#fffaf2" },
];

describe("filigrane : couleurs et place", () => {
  test("aux couleurs du film et toujours lisible (contraste 4,5 au moins entre texte et pastille)", () => {
    for (const da of CHARTES) {
      const c = couleursFiligrane(da);
      expect(contraste(c.texte, c.fond)).toBeGreaterThanOrEqual(4.5);
      expect(c.point).toBe(da.accent);
      // La pastille vient de la charte : la surface si elle existe, sinon le fond (sauf charte sans contraste possible).
      if (da.fond !== "#777777") expect(c.fond).toBe(("surface" in da ? da.surface : da.fond) as string);
    }
    expect(couleursFiligrane(CHARTES[0]).texte).toBe("#111111"); // le texte du film quand il se lit
  });

  test("en haut à droite, même taille d'écriture dans les 4 formats, loin des sous-titres", () => {
    for (const f of ["16:9", "4:5", "1:1", "9:16"] as const) {
      const { largeur, hauteur } = dimensions(f);
      const g = geometrieFiligrane(largeur, hauteur);
      expect(g.police).toBe(26);
      expect(g.marge).toBeGreaterThanOrEqual(30);
      expect(g.haut).toBeLessThan(hauteur * 0.1);
    }
    expect(TEXTE_FILIGRANE).toBe("MotionStudio");
  });
});

describe("filigrane : contrôle de mise en page", () => {
  const cadre = { largeur: 1920, hauteur: 1080 };
  const boite = (texte: string, x: number, y: number) => ({ groupe: 1, texte, police: 40, rects: [{ x, y, l: 300, h: 48 }], coupes: [] });

  test("zone en haut à droite, de la taille de la pastille", () => {
    const z = zoneFiligrane(cadre);
    expect(z.x + z.l).toBe(1920 - 32);
    expect(z.y).toBe(32);
    expect(z.l).toBeGreaterThan(200);
  });

  test("un texte sous la zone du filigrane est signalé quand le forfait le pose ; ailleurs, ou sans filigrane, rien", () => {
    expect(analyserFiligrane([boite("Titre du coin", 1550, 40)], cadre, true)).toEqual([{ regle: "filigrane", texte: "Titre du coin", probleme: "passe sous le filigrane du forfait gratuit (coin haut droit)" }]);
    expect(analyserFiligrane([boite("Titre du coin", 1550, 40)], cadre, false)).toEqual([]);
    expect(analyserFiligrane([boite("Au centre", 800, 500)], cadre, true)).toEqual([]);
    expect(decrireDefaut(2, { regle: "filigrane", texte: "Titre du coin", probleme: "passe sous le filigrane du forfait gratuit (coin haut droit)" }))
      .toBe("scène 2 : le texte « Titre du coin » passe sous le filigrane du forfait gratuit (coin haut droit), éloigne-le de ce coin");
  });
});

describe("filigrane : contrôle de la vidéo (rendu serveur et CLI web)", () => {
  // Pastille simulée par ffmpeg, de taille et de place impaires (piège du recadrage yuv420p), et vidéos de 2 s.
  const d = mkdtempSync(join(tmpdir(), "ms-fil-"));
  const png = join(d, "f.png"), avec = join(d, "avec.mp4"), sans = join(d, "sans.mp4"), cache = join(d, "cache.mp4");
  const ff = (...a: string[]) => { const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...a]); if (r.exitCode) throw new Error(r.stderr.toString()); };
  ff("-f", "lavfi", "-i", "color=c=0xf4efe6:s=181x41,drawbox=x=30:y=12:w=110:h=16:color=0x222222:t=fill,format=rgba,pad=640:360:441:13:color=0x00000000", "-frames:v", "1", png);
  ff("-f", "lavfi", "-i", "testsrc2=s=640x360:d=2:r=30", "-pix_fmt", "yuv420p", sans);
  ff("-i", sans, "-c", "copy", avec);
  ff("-i", sans, "-c", "copy", cache);

  test("une seule image sans pastille, à n'importe quelle position : refusée (chaque seconde, et tirage au hasard)", () => {
    // 2 s à 30 i/s (60 images) : la pastille manque sur l'image 37 seulement (ni au milieu d'une seconde ni la dernière).
    const trou = join(d, "trou.mp4");
    ff("-i", sans, "-i", png, "-filter_complex", "[0:v][1:v]overlay=0:0:enable='not(eq(n\\,37))'", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", trou);
    expect(controlerFiligrane(trou, png, 12, () => 0)).toBeNull(); // tirage qui ne tombe jamais sur 37 : passe
    expect(controlerFiligrane(trou, png, 12, () => 37.5 / 60)).toMatch(/image 37/); // le tirage la trouve
    // Avec le tirage cryptographique, la seule défense de la page des scènes serait de deviner : sur 60 images et
    // 10 tirages, elle passe environ une fois sur six ; sur un film réel, chaque seconde est de toute façon vue.
  }, 60_000);

  test("incrusté : contrôle passé ; absent : refusé ; recouvert après coup : refusé", () => {
    incrusterFiligrane(avec, png);
    expect(boitePastille(png).l).toBeGreaterThan(100);
    expect(controlerFiligrane(avec, png)).toBeNull();
    expect(controlerFiligrane(sans, png)).toMatch(/absent ou altéré/);
    incrusterFiligrane(cache, png);
    ff("-i", cache, "-vf", "drawbox=x=400:y=0:w=240:h=80:color=white:t=fill", "-c:v", "libx264", "-pix_fmt", "yuv420p", join(d, "cache2.mp4"));
    expect(controlerFiligrane(join(d, "cache2.mp4"), png)).toMatch(/absent ou altéré/);
  }, 60_000);
});

describe("filigrane : contrôle sur images RGBA (studio web)", () => {
  // Image 40×20 : pastille opaque de 31×11 (impaire) en haut à droite.
  const l = 40, h = 20;
  const image = (pastille: boolean, couleur = 200) => {
    const o = new Uint8ClampedArray(l * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
      const i = (y * l + x) * 4, dedans = pastille && x >= 8 && x < 39 && y >= 1 && y < 12;
      o.set(dedans ? [couleur, couleur, couleur, 255] : [0, 0, 0, 0], i);
    }
    return o;
  };
  test("même règle que le contrôle par ffmpeg : boîte opaque resserrée, écart sous le seuil si la pastille est là", () => {
    const ref = image(true);
    const b = boiteOpaque(ref, l, h);
    expect(b).toEqual({ x: 14, y: 4, l: 20, h: 5 });
    expect(ecartBoite(ref, image(true, 203), l, b)).toBeLessThan(SEUIL_ECART);
    expect(ecartBoite(ref, image(false), l, b)).toBeGreaterThan(SEUIL_ECART);
    expect(() => boiteOpaque(image(false), l, h)).toThrow(/vide/);
  });
});

describe("filigrane : images contrôlées", () => {
  test("une par seconde au moins, la dernière, plus des positions tirées au hasard (tirage de l'appelant)", () => {
    const fixes = imagesDeControle(300, 30, 0, () => 0);
    expect(fixes).toEqual([15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 299]);
    const suite = [0.01, 0.5, 0.97];
    let k = 0;
    expect(imagesDeControle(300, 30, 3, () => suite[k++])).toEqual([3, 15, 45, 75, 105, 135, 150, 165, 195, 225, 255, 285, 291, 299]);
    const a = imagesDeControle(3000, 30, 12, tirageSur), b = imagesDeControle(3000, 30, 12, tirageSur);
    expect(a.length).toBeGreaterThanOrEqual(100);
    expect(a).not.toEqual(b); // deux tirages : d'autres images (12 positions sur 3 000)
    expect(imagesDeControle(1, 30, 2, tirageSur)).toEqual([0]);
  });
});
