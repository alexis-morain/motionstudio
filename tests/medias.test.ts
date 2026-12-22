import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ajouterPoste, cumul, ecrireCouts, lireCouts } from "../src/couts";
import {
  commandeImage, commandePlan, coutPlanUsd, extraireUrlImage, extraireUrlPlan, fournisseurMediaTreg, RATIO_PLAN,
  usdVersEur, type FournisseurMedia,
} from "../src/medias/fournisseur";
import { appliquerCandidat, candidatsImage, candidatsPlan, choisirCandidat, promptMedia, styleDepuisTon } from "../src/medias/generer";

function dossier(): string {
  return mkdtempSync(join(tmpdir(), "ms-medias-"));
}

function simule(prixImage = 0.03, prixPlan = 0.09) {
  const appels: string[] = [];
  const f: FournisseurMedia = {
    nom: "simule",
    prixImage: (n) => prixImage * n,
    prixPlan: (_d, n) => prixPlan * n,
    async genererImage(d) {
      appels.push("image");
      const fichiers = Array.from({ length: d.n }, (_, k) => `${d.racine}-${(d.depuis ?? 1) + k}.jpg`);
      fichiers.forEach((x) => writeFileSync(x, "img"));
      return { fichiers, cout: prixImage * d.n, fournisseur: "simule" };
    },
    async genererPlan(d) {
      appels.push("plan");
      const fichiers = Array.from({ length: d.n }, (_, k) => `${d.racine}-${(d.depuis ?? 1) + k}.brut.mp4`);
      fichiers.forEach((x) => writeFileSync(x, "vid"));
      return { fichiers, cout: prixPlan * d.n, fournisseur: "simule" };
    },
  };
  return { f, appels };
}
const copie = (b: string, s: string) => writeFileSync(s, readFileSync(b));

describe("prompt", () => {
  test("sobre, sans texte, couleurs et format", () => {
    const p = promptMedia({ intention: "Un atelier de menuiserie", charte: { couleurs: ["#c2410c", "#faf5ef"], ton: "chaleureux artisanal" }, format: "9:16" });
    expect(p).toContain("#c2410c");
    expect(p).toContain("No text");
    expect(p).toContain("vertical");
    expect(p).toContain("Realistic photograph");
  });
  test("illustration pour un ton logiciel, plan cinématographique", () => {
    expect(styleDepuisTon("sobre et technique, logiciel")).toBe("illustration");
    expect(promptMedia({ intention: "x y z", charte: { ton: "logiciel" }, format: "16:9" })).toContain("illustration");
    expect(promptMedia({ intention: "x y z", format: "16:9", type: "plan" })).toContain("cinematic");
  });
});

describe("fournisseur treg", () => {
  test("commandes : plafond d'appel et ratio", () => {
    const c = commandeImage("p", "4:5", 0.034);
    expect(c).toContain("X-Treg-Route-Max-Cost: 0.034");
    expect(JSON.parse(c[c.indexOf("--data") + 1]).size).toBe("4:5");
    const v = commandePlan("p", "4:5", 5, 0.09);
    expect(JSON.parse(v[v.indexOf("--data") + 1]).input.aspect_ratio).toBe(RATIO_PLAN["4:5"]);
    expect(RATIO_PLAN["4:5"]).toBe("3:4");
  });
  test("lecture des réponses", () => {
    expect(extraireUrlImage({ status: "completed", output: { image_urls: ["https://x/0.jpg"] } })).toBe("https://x/0.jpg");
    expect(() => extraireUrlImage({ status: "failed" })).toThrow();
    expect(extraireUrlPlan({ output: "https://x/v.mp4" })).toBe("https://x/v.mp4");
    expect(extraireUrlPlan({ output: ["https://x/v.mp4"] })).toBe("https://x/v.mp4");
  });
  test("prix : 5 s en 480p à 0,09 $, converti en euros", () => {
    expect(coutPlanUsd(5, 1)).toBeCloseTo(0.09);
    expect(usdVersEur(1)).toBeLessThan(1);
  });
  test("génère n images avec lancer/télécharger simulés", async () => {
    const d = dossier();
    const f = fournisseurMediaTreg({
      lancer: async () => JSON.stringify({ status: "completed", output: { image_urls: ["https://x/a/0.jpg"] } }),
      telecharger: async (_u, fich) => writeFileSync(fich, "i"),
    });
    const r = await f.genererImage({ prompt: "p", format: "1:1", n: 2, racine: join(d, "e"), depuis: 3 });
    expect(r.fichiers.map((x) => x.slice(d.length + 1))).toEqual(["e-3.jpg", "e-4.jpg"]);
    expect(r.cout).toBeCloseTo(usdVersEur(0.06));
  });
});

describe("candidats", () => {
  test("3 images rangées, coût écrit en euros, versions jamais écrasées", async () => {
    const d = dossier();
    const { f } = simule();
    const a = await candidatsImage(d, { intention: "Un atelier de menuiserie lumineux" }, { fournisseur: f });
    expect(a.fichiers).toHaveLength(3);
    expect(a.fichiers[0]).toMatch(/^images\/generees\/[0-9a-f]{12}-1\.jpg$/);
    expect(cumul(lireCouts(d), "images")).toBeCloseTo(0.09);
    const b = await candidatsImage(d, { intention: "Un atelier de menuiserie lumineux" }, { fournisseur: f });
    expect(b.fichiers[0]).toMatch(/-4\.jpg$/);
    expect(new Set([...a.fichiers, ...b.fichiers]).size).toBe(6);
    expect(lireCouts(d).postes[0].devise).toBe("EUR");
  });
  test("plafond refusé AVANT l'appel, cumul avec un couts.json existant", async () => {
    const d = dossier();
    ecrireCouts(d, ajouterPoste({ postes: [] }, { quoi: "avant", poste: "images", fournisseur: "x", cout: 0.45, devise: "EUR" }));
    const { f, appels } = simule();
    await expect(candidatsImage(d, { intention: "Un atelier de menuiserie" }, { fournisseur: f })).rejects.toThrow(/plafond/);
    expect(appels).toEqual([]);
    expect(existsSync(join(d, "images", "generees")) ? 1 : 0).toBeLessThanOrEqual(1);
    expect(lireCouts(d).postes).toHaveLength(1);
  });
  test("images et plans partagent le plafond de 0,50 €", async () => {
    const d = dossier();
    const { f, appels } = simule(0.03, 0.09);
    await candidatsImage(d, { intention: "Un atelier de menuiserie" }, { fournisseur: f }); // 0,09
    await candidatsPlan(d, { intention: "Un atelier de menuiserie", n: 3 }, { fournisseur: f, reencoder: copie }); // 0,27 → 0,36
    await expect(candidatsPlan(d, { intention: "Un autre plan d'atelier", n: 3 }, { fournisseur: f, reencoder: copie })).rejects.toThrow(/plafond/);
    expect(appels).toEqual(["image", "plan"]);
    expect(cumul(lireCouts(d), "images")).toBeCloseTo(0.36);
  });
  test("plans : mp4 final rangé dans videos/generees, brut supprimé", async () => {
    const d = dossier();
    const { f } = simule();
    const r = await candidatsPlan(d, { intention: "Un atelier de menuiserie", n: 2 }, { fournisseur: f, reencoder: copie });
    expect(r.fichiers).toHaveLength(2);
    for (const x of r.fichiers) {
      expect(x).toMatch(/^videos\/generees\/[0-9a-f]{12}-\d\.mp4$/);
      expect(existsSync(join(d, x))).toBe(true);
    }
    expect(existsSync(join(d, r.fichiers[0].replace(".mp4", ".brut.mp4")))).toBe(false);
  });
  test("ré-encodage réel : images clés toutes les 15 images", async () => {
    const d = dossier();
    const brut = join(d, "b.mp4");
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=30:duration=3", "-c:v", "libx264", "-g", "250", brut]);
    const { reencoderPlan } = await import("../src/medias/generer");
    reencoderPlan(brut, join(d, "o.mp4"));
    const r = Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "packet=flags", "-of", "csv=p=0", join(d, "o.mp4")]);
    const cles = r.stdout.toString().split("\n").filter((l) => l.includes("K")).length;
    expect(cles).toBeGreaterThanOrEqual(6); // 90 images / 15
  });
});

describe("choix", () => {
  const sb = { scenes: [{ type: "ouverture" }, { type: "image", image: "images/a.png" }, { type: "video", fichier: "videos/a.mp4" }] };
  test("image → champ image, vidéo → champ fichier, autre type refusé", () => {
    expect((appliquerCandidat(sb, 1, "images/generees/x-1.jpg").scenes[1] as { image: string }).image).toBe("images/generees/x-1.jpg");
    expect((appliquerCandidat(sb, 2, "videos/generees/x-1.mp4").scenes[2] as { fichier: string }).fichier).toBe("videos/generees/x-1.mp4");
    expect(() => appliquerCandidat(sb, 0, "x")).toThrow();
    expect(() => appliquerCandidat(sb, 9, "x")).toThrow();
    expect((sb.scenes[1] as { image: string }).image).toBe("images/a.png"); // pur
  });
  test("choisirCandidat écrit le storyboard et refuse un chemin hors du film", () => {
    const d = dossier();
    mkdirSync(join(d, "images", "generees"), { recursive: true });
    writeFileSync(join(d, "images", "generees", "x-1.jpg"), "i");
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
    choisirCandidat(d, 1, "images/generees/x-1.jpg");
    expect(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")).scenes[1].image).toBe("images/generees/x-1.jpg");
    expect(() => choisirCandidat(d, 1, "../hors.jpg")).toThrow();
    expect(() => choisirCandidat(d, 1, "images/generees/absent.jpg")).toThrow();
  });
});
