// Premier usage, défaut 5 : Thomas lit « SAS Radar », « frilances ». Lexique appliqué au seul texte de la synthèse.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appliquerLexique, lexiqueParDefaut, lireLexique } from "../src/voix/prononciation";
import { voixDuFilm } from "../src/voix/voix";

describe("lexique de prononciation", () => {
  test("une entrée par ligne, commentaires et lignes vides ignorés", () => {
    expect(lireLexique("# note\n\nSaaS = Sass\n  freelances=free lances \nmauvaise ligne\n")).toEqual([["SaaS", "Sass"], ["freelances", "free lances"]]);
  });

  test("mot entier, sans tenir compte de la casse", () => {
    const l = lireLexique("SaaS = Sass\nfreelances = free lances");
    expect(appliquerLexique("SaaS Radar teste les saas pour les freelances.", l)).toBe("Sass Radar teste les Sass pour les free lances.");
    expect(appliquerLexique("Les SaaSeries et freelancesque restent.", l)).toBe("Les SaaSeries et freelancesque restent.");
  });

  test("le fichier livré corrige SaaS et freelances", () => {
    expect(appliquerLexique("SaaS Radar, pour les freelances", lexiqueParDefaut())).toBe("Sass Radar, pour les free lances");
  });

  test("appliqué au texte synthétisé seulement : le storyboard garde le texte écrit", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "ms-prononce-"));
    const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ da, voixOff: { moteur: "mac", voix: "Thomas" }, scenes: [
      { type: "accroche", duree: 3, lignes: ["Une ligne."], voix: { texte: "SaaS Radar aide les freelances." } },
      { type: "fin", duree: 4, marque: "M", phrase: "Une phrase.", cta: "m.fr" },
    ] }));
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ langue: "fr" }));
    const dits: string[] = [];
    await voixDuFilm(dossier, undefined, { synthetiser: async (texte, _m, _v, sortie) => {
      dits.push(texte);
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "1", sortie]);
    } });
    expect(dits).toEqual(["Sass Radar aide les free lances."]);
    expect(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")).scenes[0].voix.texte).toBe("SaaS Radar aide les freelances.");
  });
});
