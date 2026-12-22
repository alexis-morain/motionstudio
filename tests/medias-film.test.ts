import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { charteDe, genererPourScene, intentionDe, lireGeneres } from "../src/medias/integrer";
import type { FournisseurMedia } from "../src/medias/fournisseur";
import { film } from "../src/film/schema";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null, palette: ["#ff5a1f", "#2a6f97"] };
const fin = { type: "fin", duree: 5, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" };

describe("images générées dans le film (lot 5.4)", () => {
  test("intention par défaut et couleurs de la charte", () => {
    const f = film.parse({ da, scenes: [{ type: "image", duree: 4, image: "images/a.jpg", titre: "Un escalier en chêne", legende: "Posé à Tours" }, fin] });
    expect(intentionDe(f, 0)).toBe("Un escalier en chêne. Posé à Tours");
    expect(charteDe(f, "chaleureux").couleurs).toEqual(["#ff5a1f", "#2a6f97", "#ffffff"]);
    expect(() => intentionDe(f, 1)).toThrow(/ni une image/);
  });

  test("trois candidats listés pour le studio, coût noté", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-gen-"));
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ da, format: "4:5", scenes: [{ type: "image", duree: 4, image: "images/a.jpg", titre: "Un escalier" }, fin] }));
    const faux: FournisseurMedia = {
      nom: "faux", prixImage: (n) => 0.03 * n, prixPlan: () => 0.1,
      async genererImage(d) { const fichiers = [0, 1, 2].map((k) => `${d.racine}-${(d.depuis ?? 1) + k}.jpg`); for (const f of fichiers) await Bun.write(f, "x"); return { fichiers, cout: 0.09, fournisseur: "faux" }; },
      async genererPlan() { throw new Error("non"); },
    } as unknown as FournisseurMedia;
    const c = await genererPourScene(dossier, 0, "image", { fournisseur: faux });
    expect(c.fichiers).toHaveLength(3);
    expect(lireGeneres(dossier)["0"]).toMatchObject({ type: "image", fichiers: c.fichiers });
    expect(JSON.parse(await Bun.file(join(dossier, "couts.json")).text()).postes[0].poste).toBe("images");
  });
});
