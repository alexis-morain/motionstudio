import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Audio as AudioWeb, Video as VideoWeb } from "@remotion/media";
import { Audio as AudioServeur, OffthreadVideo } from "remotion";
import { composantsMedias, fluideActif, formatPolice } from "../src/film/moteur";

const RACINE = join(import.meta.dir, "..");

describe("composants médias selon le moteur de rendu", () => {
  test("rendu web : Video et Audio de @remotion/media, début de la vidéo en trimBefore", () => {
    const { Video, Audio } = composantsMedias("web");
    const v = Video({ src: "v.mp4", debutImage: 12, muet: true, style: { width: 10 } })!;
    expect(v.type).toBe(VideoWeb);
    expect(v.props).toMatchObject({ src: "v.mp4", trimBefore: 12, muted: true, style: { width: 10 } });
    // objectFit passé en prop : @remotion/media ignore style.objectFit (face caméra en « contain » en 9:16, vu le 8/12).
    const c = Video({ src: "v.mp4", style: { width: 10, objectFit: "cover" } })!;
    expect(c.props).toMatchObject({ objectFit: "cover", style: { width: 10 } });
    expect((c.props as { style: Record<string, unknown> }).style.objectFit).toBeUndefined();
    const a = Audio({ src: "a.wav", volume: 0.5 })!;
    expect(a.type).toBe(AudioWeb);
    expect(a.props).toMatchObject({ src: "a.wav", volume: 0.5 });
  });

  test("rendu serveur : composants d'aujourd'hui (OffthreadVideo, Audio de remotion)", () => {
    const { Video, Audio } = composantsMedias("serveur");
    const v = Video({ src: "v.mp4", debutImage: 12, muet: true })!;
    expect(v.type).toBe(OffthreadVideo);
    expect(v.props).toMatchObject({ src: "v.mp4", trimBefore: 12, muted: true });
    expect(Audio({ src: "a.wav" })!.type).toBe(AudioServeur);
  });

  test("aucune scène n'importe OffthreadVideo ni Audio de remotion en direct : tout passe par moteur.tsx", () => {
    const fichiers = ["src/film", "src/scenes"].flatMap((d) => readdirSync(join(RACINE, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f)));
    const fautifs = fichiers.filter((f) => f !== "src/film/moteur.tsx").filter((f) => {
      const code = readFileSync(join(RACINE, f), "utf8");
      const imports = [...code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"remotion"/g)].map((m) => m[1]).join(",");
      return /\b(OffthreadVideo|Audio|Html5Audio|Html5Video|Video)\b/.test(imports);
    });
    expect(fautifs).toEqual([]);
  });
});

describe("anti-tremblement", () => {
  test("coupé dans le rendu web (le zoom CSS y dessine le texte à demi-taille), gardé au rendu serveur", () => {
    expect(fluideActif({ moteur: "web" })).toBe(false);
    expect(fluideActif({ moteur: "web", fluide: true })).toBe(false);
    // Capture « HTML-in-canvas » (lot W2, essai W-7) : le texte garde sa taille, l'anti-tremblement revient.
    expect(fluideActif({ moteur: "web", captureHtml: true })).toBe(true);
    expect(fluideActif({ moteur: "web", captureHtml: true, fluide: false })).toBe(false);
    expect(fluideActif({})).toBe(true);
    expect(fluideActif({ moteur: "serveur", fluide: false })).toBe(false);
  });
});

describe("format des polices", () => {
  test("déduit de l'extension, pour loadFont avec une URL blob:", () => {
    expect(formatPolice("polices/inter-700.woff2")).toBe("woff2");
    expect(formatPolice("polices/a.WOFF")).toBe("woff");
    expect(formatPolice("polices/a.otf")).toBe("opentype");
    expect(formatPolice("polices/a.ttf")).toBe("truetype");
    expect(formatPolice("polices/a")).toBeUndefined();
  });
});
