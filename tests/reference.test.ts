import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detecterPlans, fusionnerPlansCourts, lireCoupes, plansDepuisCoupes } from "../src/reference/coupes";
import { consigneStoryboard, extraireFiche, ficheEnMarkdown, promptFiche, type Fiche } from "../src/reference/fiche";
import { estLien, ytDlpInstalle } from "../src/reference/telecharger";

const sortie = `
[Parsed_showinfo_1 @ 0x1] n:   0 pts:  75000 pts_time:2.5      duration: 1 fmt:yuv420p
[Parsed_showinfo_1 @ 0x1] n:   1 pts: 150000 pts_time:5.04     duration: 1 fmt:yuv420p
frame=  3 fps=0.0 q=-0.0 size=N/A time=00:00:07.50
`;

describe("coupes", () => {
  test("lecture de la sortie showinfo", () => {
    expect(lireCoupes(sortie)).toEqual([2.5, 5.04]);
    expect(lireCoupes("rien")).toEqual([]);
  });
  test("plans depuis les coupes", () => {
    expect(plansDepuisCoupes([2.5, 5], 7.5)).toEqual([
      { debut: 0, fin: 2.5 }, { debut: 2.5, fin: 5 }, { debut: 5, fin: 7.5 },
    ]);
    expect(plansDepuisCoupes([], 4)).toEqual([{ debut: 0, fin: 4 }]);
    // coupes hors de la vidéo ou en double ignorées
    expect(plansDepuisCoupes([0, 2, 2, 9], 4)).toEqual([{ debut: 0, fin: 2 }, { debut: 2, fin: 4 }]);
  });
  test("fusion des plans trop courts", () => {
    const plans = [{ debut: 0, fin: 0.3 }, { debut: 0.3, fin: 3 }, { debut: 3, fin: 3.2 }, { debut: 3.2, fin: 6 }];
    expect(fusionnerPlansCourts(plans, 0.6)).toEqual([{ debut: 0, fin: 3.2 }, { debut: 3.2, fin: 6 }]);
    expect(fusionnerPlansCourts([{ debut: 0, fin: 0.2 }], 0.6)).toEqual([{ debut: 0, fin: 0.2 }]);
  });
});

describe("téléchargement", () => {
  test("reconnaît un lien", () => {
    expect(estLien("https://youtu.be/abc")).toBe(true);
    expect(estLien("/Users/a/video.mp4")).toBe(false);
  });
});

const fiche: Fiche = {
  accroche: "Question choc sur fond sombre",
  plans: [
    { debut: 0, fin: 2.5, description: "Titre", transition: "rideau" },
    { debut: 2.5, fin: 5, description: "Appareil", transition: "zoom-avant" },
    { debut: 5, fin: 7.5, description: "Appel à l'action", transition: "inconnue" },
  ],
  rythme: "rapide, coupes toutes les 2,5 s",
  reste: ["structure en 3 plans", "rythme"],
  remplace: ["marque", "textes"],
};

describe("fiche", () => {
  test("prompt avec images et plans", () => {
    const p = promptFiche([{ debut: 0, fin: 2.5, image: "/x/plan-1.jpg" }]);
    expect(p).toContain("/x/plan-1.jpg");
    expect(p).toContain("zoom-arriere");
  });
  test("extraction du JSON de la réponse", () => {
    const f = extraireFiche("Voici :\n```json\n" + JSON.stringify(fiche) + "\n```");
    expect(f.plans.length).toBe(3);
    expect(() => extraireFiche("pas de json")).toThrow();
  });
  test("markdown", () => {
    const md = ficheEnMarkdown(fiche);
    expect(md).toContain("Accroche");
    expect(md).toContain("Ce qui reste");
    expect(md).toContain("2,5 s");
  });
  test("consigne du storyboard", () => {
    const c = consigneStoryboard(fiche);
    expect(c).toContain("3 scènes");
    expect(c).toContain("2,5 s");
    expect(c).toContain("zoom-avant");
    expect(c).not.toContain("inconnue");
  });
});

describe("intégration ffmpeg", () => {
  test("3 plans de couleurs différentes -> 3 plans", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ms-ref-"));
    const video = join(dir, "synth.mp4");
    const r = Bun.spawnSync(["ffmpeg", "-y", "-v", "error",
      "-f", "lavfi", "-i", "color=c=red:s=320x180:d=2:r=25",
      "-f", "lavfi", "-i", "color=c=blue:s=320x180:d=2:r=25",
      "-f", "lavfi", "-i", "color=c=green:s=320x180:d=2:r=25",
      "-filter_complex", "[0][1][2]concat=n=3:v=1:a=0,format=yuv420p", video]);
    expect(r.exitCode).toBe(0);
    const plans = await detecterPlans(video, join(dir, "images"));
    expect(plans.length).toBe(3);
    expect(plans[1].debut).toBeCloseTo(2, 0);
    expect(readdirSync(join(dir, "images")).length).toBe(3);
    expect(existsSync(plans[0].image)).toBe(true);
  }, 30000);
  test("yt-dlp détecté ou non, sans planter", () => {
    expect(typeof ytDlpInstalle()).toBe("boolean");
  });
});

test("le storyboard suit la fiche d'une référence posée sur le film (intégration 5.6)", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { genererStoryboard } = await import("../src/storyboard/generer");
  const dossier = mkdtempSync(join(tmpdir(), "ms-ref-sb-"));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "https://exemple.fr", langue: "fr", titre: "Exemple", description: "", h1: "", h2: [], boutons: [],
    paragraphes: [], texteSource: "Exemple", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
  mkdirSync(join(dossier, "reference"));
  writeFileSync(join(dossier, "reference", "fiche.json"), JSON.stringify({ accroche: "Une question choc", rythme: "nerveux", reste: ["l'ordre"], remplace: ["la marque"],
    plans: [{ debut: 0, fin: 2, description: "Gros titre", transition: "zoom-avant" }, { debut: 2, fin: 5, description: "Démonstration" }] }));
  const prompts: string[] = [];
  const fin = { type: "fin", duree: 4, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" };
  await genererStoryboard(dossier, "", (p) => { prompts.push(p); return JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Une ligne."] }, fin] }); }, { reglages: {} }, async () => []);
  expect(prompts[0]).toContain("Gros titre");
  expect(prompts[0]).toContain("zoom-avant");
});
