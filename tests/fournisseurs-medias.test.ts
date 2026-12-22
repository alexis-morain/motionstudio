// Lot 0.5 : parties pures des fournisseurs directs (Gemini Interactions pour Lyria et les images, Replicate pour les
// plans) partagées par le Worker, le moteur et le studio web : prix relevés, crédits, bornes des demandes, lecture des
// réponses. Aucun appel réel.
import { describe, expect, test } from "bun:test";
import prix from "../src/fournisseurs/prix-medias.json";
import {
  corpsImage, corpsMusique, corpsPlan, coutImagesUsd, coutMusiqueUsd, coutPlanUsd, creditsImages, creditsMusique, creditsPlan,
  etatPrediction, lireInteraction, MODELE_IMAGE, MODELE_PLAN, modeleMusique, validerImages, validerMusique, validerPlan,
} from "../src/fournisseurs/medias-commun";
import { PLAFONDS } from "../src/couts-commun";
import { TAUX_USD_EUR } from "../src/medias/fournisseur";

describe("prix relevés", () => {
  test("chaque prix vient du fichier daté et sourcé", () => {
    expect(prix.date).toBe("2026-12-09");
    expect(coutMusiqueUsd("lyria-3-clip-preview")).toBe(0.04);
    expect(coutMusiqueUsd("lyria-3.5")).toBe(0.08);
    expect(coutImagesUsd(3)).toBeCloseTo(0.1008, 6);
    expect(coutPlanUsd(5)).toBeCloseTo(0.09, 6);
    expect(() => coutMusiqueUsd("inconnu" as never)).toThrow();
    for (const p of [prix.musique, prix.images, prix.plans, prix.voix]) expect(p.source).toMatch(/^https:\/\//);
  });

  test("modèle de musique choisi par la durée (même règle que treg)", () => {
    expect(modeleMusique(20)).toBe("lyria-3-clip-preview");
    expect(modeleMusique(30)).toBe("lyria-3-clip-preview");
    expect(modeleMusique(31)).toBe("lyria-3.5");
  });

  test("un appel tient toujours sous le plafond par film", () => {
    expect(coutMusiqueUsd("lyria-3.5")).toBeLessThanOrEqual(PLAFONDS.musique!.max);
    expect(coutImagesUsd(3) * TAUX_USD_EUR).toBeLessThanOrEqual(PLAFONDS.images!.max);
    expect(coutPlanUsd(12) * TAUX_USD_EUR).toBeLessThanOrEqual(PLAFONDS.images!.max);
  });

  test("crédits : grille provisoire du service (1 musique, 1 par 3 images, 2 par 5 s de plan)", () => {
    expect(creditsMusique()).toBe(1);
    expect(creditsImages(1)).toBe(1);
    expect(creditsImages(3)).toBe(1);
    expect(creditsPlan(5)).toBe(2);
    expect(creditsPlan(8)).toBe(4);
  });
});

describe("bornes des demandes", () => {
  test("musique : prompt borné, durée de 5 s à 3 min", () => {
    expect(validerMusique({ prompt: "calme", duree: 25 })).toEqual({ ok: true, prompt: "calme", duree: 25, modele: "lyria-3-clip-preview" });
    expect(validerMusique({ prompt: "", duree: 25 }).ok).toBe(false);
    expect(validerMusique({ prompt: "x".repeat(2001), duree: 25 }).ok).toBe(false);
    expect(validerMusique({ prompt: "a", duree: 900 }).ok).toBe(false);
    expect(validerMusique({ prompt: "a", duree: "30" }).ok).toBe(false);
  });

  test("images : 1 à 3 par appel, formats connus", () => {
    expect(validerImages({ prompt: "un atelier", format: "9:16", n: 3 })).toMatchObject({ ok: true, n: 3, format: "9:16" });
    expect(validerImages({ prompt: "un atelier", format: "9:16", n: 4 }).ok).toBe(false);
    expect(validerImages({ prompt: "un atelier", format: "2:1", n: 1 }).ok).toBe(false);
    expect(validerImages({ prompt: "un atelier", format: "1:1" })).toMatchObject({ ok: true, n: 3 });
  });

  test("plan : un plan par appel, durée ramenée entre 4 et 12 s", () => {
    expect(validerPlan({ prompt: "vagues", format: "16:9", duree: 30 })).toMatchObject({ ok: true, duree: 12 });
    expect(validerPlan({ prompt: "vagues", format: "4:5", duree: 5 })).toMatchObject({ ok: true, duree: 5 });
    expect(validerPlan({ prompt: "", format: "4:5", duree: 5 }).ok).toBe(false);
  });
});

describe("requêtes et réponses des fournisseurs", () => {
  test("corps Interactions : musique (texte seul) et image (format, 1K, JPEG)", () => {
    expect(corpsMusique("lyria-3-clip-preview", "calme")).toEqual({ model: "lyria-3-clip-preview", input: "calme" });
    expect(corpsImage("vue d'atelier", "4:5")).toEqual({
      model: MODELE_IMAGE, input: "vue d'atelier",
      response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: "4:5", image_size: "1K" },
    });
  });

  test("réponse Interactions : audio, images et texte lus dans les étapes model_output", () => {
    const r = lireInteraction({
      id: "i-1",
      steps: [
        { type: "user_input", content: [{ type: "text", text: "pas moi" }] },
        { type: "model_output", content: [{ type: "text", text: "[0:00] Intro\n[0:08.5] Drop" }, { type: "audio", data: "QUJD", mime_type: "audio/mpeg" }] },
        { type: "model_output", content: [{ type: "image", data: "SU1H", mime_type: "image/jpeg" }] },
      ],
    });
    expect(r.texte).toBe("[0:00] Intro\n[0:08.5] Drop");
    expect(r.audio).toEqual({ data: "QUJD", mime: "audio/mpeg" });
    expect(r.images).toEqual([{ data: "SU1H", mime: "image/jpeg" }]);
    expect(lireInteraction(null)).toEqual({ texte: "", images: [] });
  });

  test("Replicate : corps de la prédiction et états", () => {
    expect(MODELE_PLAN).toBe("bytedance/seedance-1-lite");
    expect(corpsPlan("vagues", "4:5", 5)).toEqual({ input: { prompt: "vagues", duration: 5, resolution: "480p", aspect_ratio: "3:4" } });
    expect(etatPrediction({ id: "p", status: "starting" })).toEqual({ etat: "en_cours", id: "p" });
    expect(etatPrediction({ id: "p", status: "processing" })).toEqual({ etat: "en_cours", id: "p" });
    expect(etatPrediction({ id: "p", status: "succeeded", output: "https://x/v.mp4" })).toEqual({ etat: "fait", id: "p", url: "https://x/v.mp4" });
    expect(etatPrediction({ id: "p", status: "succeeded", output: ["https://x/v.mp4"] })).toMatchObject({ etat: "fait", url: "https://x/v.mp4" });
    expect(etatPrediction({ id: "p", status: "succeeded", output: null })).toMatchObject({ etat: "echec" });
    expect(etatPrediction({ id: "p", status: "failed", error: "NSFW" })).toEqual({ etat: "echec", id: "p", erreur: "NSFW" });
    expect(etatPrediction({ id: "p", status: "canceled" })).toMatchObject({ etat: "echec" });
  });
});
