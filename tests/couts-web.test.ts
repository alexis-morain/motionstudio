// Studio web connecté à un service facultatif : confirmations de coût en unités du service (jamais en argent, jamais en
// « crédits »), en français et en anglais ; unités d'une génération calculées comme le service les compte.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { creditsGeneration, creditsImages, creditsMusique, creditsPlan } from "../src/fournisseurs/medias-commun";
import { fr } from "../ui/src/i18n/fr";
import { en } from "../ui/src/i18n/en";

const ARGENT = /[$€]|\bUSD\b|\bEUR\b|centimes?|cents?\b|dollars?|euros?/i;

describe("coûts du studio web en unités du service", () => {
  test("unités d'une génération : celles du service (3 images, 3 plans à la durée de la scène)", () => {
    expect(creditsGeneration("image", 4)).toBe(creditsImages(3));
    expect(creditsGeneration("plan", 5)).toBe(creditsPlan(5) * 3);
    expect(creditsGeneration("plan", 20)).toBe(creditsPlan(8) * 3); // plan borné à 8 s
    expect(creditsGeneration("plan", 1)).toBe(creditsPlan(4) * 3);
  });

  test("confirmations et prix : unités du service, sans argent ni crédits, dans les deux langues", () => {
    for (const [langue, t, mot] of [["fr", fr, /unités? du service/], ["en", en, /service units?/]] as const) {
      const textes = [
        t.couts.voixAvantRendu(2), t.couts.voix(1), t.couts.musique(creditsMusique()), t.couts.generation(true, 1), t.couts.generation(false, 6),
        t.couts.originaleDetail(1), t.generer.boutonCredits(true, 1), t.generer.lanceeCredits(false, 6),
      ];
      for (const x of textes) {
        expect(x, `${langue} : ${x}`).toMatch(mot);
        expect(ARGENT.test(x), `${langue} : ${x}`).toBe(false);
        expect(/cr[ée]dits?/i.test(x), `${langue} : ${x}`).toBe(false);
      }
    }
    expect(en.couts.voix(1)).toBe("Synthesize the missing ElevenLabs voices: 1 service unit. Continue?");
    expect(en.couts.musique(2)).toBe("The original music (Lyria) costs 2 service units. Continue?");
    expect(fr.couts.musique(1)).toBe("La musique originale (Lyria) coûte 1 unité du service. Continuer ?");
  });

  test("le studio ne pose plus de question de coût écrite en dur : chaque confirm() passe par les textes traduits", () => {
    const dossier = join(import.meta.dir, "../ui/src");
    const fichiers = readdirSync(dossier, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("i18n"));
    const enDur = fichiers.flatMap((f) => [...readFileSync(join(dossier, f), "utf8").matchAll(/confirm\(\s*[`"']/g)].map(() => f));
    expect(enDur).toEqual([]);
  });
});
