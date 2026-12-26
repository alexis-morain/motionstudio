// Zones masquées par l'interface des réseaux en 9:16 (lot C2) : règle de contrôle, non bloquante.
import { describe, expect, test } from "bun:test";
import { avisLint, messagesLint } from "../src/film/lint-commun";
import { lireDefaut } from "../src/film/lint-lecture";
import { analyserBoites, decrireDefaut, type BoiteTexte } from "../src/film/mise-en-page";
import { parametresSousTitres } from "../src/film/sous-titres-texte";
import { bandesDe, RESEAUX } from "../src/film/zones-reseaux";
import { traduireMessage } from "../src/i18n/moteur";

const cadre = { largeur: 1080, hauteur: 1920 };
const boite = (texte: string, x: number, y: number, l: number, h: number, groupe = 1): BoiteTexte => ({ groupe, texte, police: h, rects: [{ x, y, l, h }], coupes: [] });

describe("zones masquées", () => {
  test("texte au centre : rien ; en 16:9, 4:5 et 1:1 la règle ne s'applique pas", () => {
    expect(analyserBoites([boite("Centre", 100, 700, 700, 90)], cadre)).toEqual([]);
    for (const hauteur of [608, 1080, 1350]) expect(analyserBoites([boite("Bas", 100, hauteur - 100, 700, 80)], { largeur: 1080, hauteur })).toEqual([]);
  });
  test("texte tout en bas : sous la légende des trois réseaux", () => {
    expect(analyserBoites([boite("Adresse", 100, 1700, 700, 80)], cadre)).toEqual([{ regle: "zone-masquee", texte: "Adresse", cote: "bas", reseaux: ["TikTok", "Reels", "Shorts"] }]);
  });
  test("un peu plus haut, TikTok seul le couvre ; le bord droit ne gêne qu'à hauteur des boutons", () => {
    expect(analyserBoites([boite("Légende", 100, 1410, 700, 80)], cadre)).toEqual([{ regle: "zone-masquee", texte: "Légende", cote: "bas", reseaux: ["TikTok"] }]);
    expect(analyserBoites([boite("Titre large", 100, 400, 960, 80)], cadre)).toEqual([]);
    expect(analyserBoites([boite("Titre large", 100, 1100, 960, 80)], cadre)).toMatchObject([{ regle: "zone-masquee", cote: "droite" }]);
  });
  test("simple avis : jamais parmi les défauts qui font refuser une scène", () => {
    const r = [{ scene: 2, image: 10, defauts: analyserBoites([boite("Adresse", 100, 1700, 700, 80)], cadre) }];
    expect(messagesLint(r)).toEqual([]);
    expect(avisLint(r)).toEqual(["scène 2 : le texte « Adresse » passe sous la légende de TikTok, Reels et Shorts"]);
    expect(traduireMessage(avisLint(r)[0], "en")).toBe("scene 2: the text \"Adresse\" sits under the caption of TikTok, Reels and Shorts");
  });
  test("relu de la page sans perte, réseaux inconnus écartés", () => {
    const d = { regle: "zone-masquee", texte: "Adresse", cote: "bas", reseaux: ["TikTok", "<b>"] };
    expect(lireDefaut(d)).toEqual({ ...d, reseaux: ["TikTok"] } as never);
    expect(lireDefaut({ ...d, reseaux: ["x"] })).toBeNull();
  });
  test("les sous-titres 9:16 restent au-dessus de la légende des trois réseaux", () => {
    const haut = Math.min(...RESEAUX.map((r) => bandesDe(r).find((b) => b.cote === "bas")!.y)) * 1920;
    expect(1920 - parametresSousTitres("vertical", 1920).bas).toBeLessThanOrEqual(haut);
  });
});
