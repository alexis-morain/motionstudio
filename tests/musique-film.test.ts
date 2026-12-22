import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bornesCalage, poserMusiqueGeneree } from "../src/musique/integrer";
import type { FournisseurMusique } from "../src/musique/fournisseur";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 5, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

// Musique simulée : des clics toutes les 0,5 s (des temps forts nets).
function faux(appels: unknown[]): FournisseurMusique {
  return {
    nom: "faux",
    async generer(d) {
      appels.push(d);
      const f = join(tmpdir(), `ms-mus-${Date.now()}.mp3`);
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc='if(lt(mod(t,0.5),0.03),sin(2*PI*800*t),0)':d=30", f]);
      return { fichier: f, cout: 0.04, fournisseur: "faux" };
    },
  };
}

describe("musique générée dans le film (lot 2.6)", () => {
  test("bornes de calage : ±0,25 s, jamais sous la voix ni sous le minimum du gabarit", () => {
    expect(bornesCalage({ type: "accroche", duree: 3 } as never)).toEqual([2.75, 3.25]);
    expect(bornesCalage({ type: "accroche", duree: 3, voix: { texte: "x", duree: 2.6 } } as never)).toEqual([3, 3.25]);
    expect(bornesCalage({ type: "accroche", duree: 3.5, voix: { texte: "x", duree: 2.6 } } as never)).toEqual([3.25, 3.75]);
  });

  test("la musique est posée au storyboard, les coupes calées sur les temps forts, la durée totale gardée", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-musfilm-"));
    const scenes = [{ type: "accroche", duree: 3.1, lignes: ["Une ligne."] }, { type: "accroche", duree: 3.05, lignes: ["Une autre ligne."] }, fin];
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ da, scenes }));
    const appels: unknown[] = [];
    const r = await poserMusiqueGeneree(dossier, { humeur: "électro légère" }, { fournisseur: faux(appels) });
    const sb = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    expect(sb.musique.credit).toContain("Lyria");
    expect(existsSync(join(dossier, sb.musique.chemin))).toBe(true);
    expect(appels).toHaveLength(1);
    // Durée totale gardée à l'image près (le film compte en images entières).
    const images = (d: number[]) => d.reduce((a, b) => a + Math.round(b * 30), 0);
    expect(images(sb.scenes.map((s: { duree: number }) => s.duree))).toBe(images(scenes.map((s) => s.duree)));
    expect(r.calees).toBeGreaterThan(0);
  }, 60_000);
});
