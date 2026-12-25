// Préférences de l'utilisateur (réglables dans l'app, sans .env) : lecture tolérante, écriture stricte, effet à chaud.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appliquerPreferences, brancherPreferences, lirePreferences, PLAFOND_MAX, type Preferences } from "../src/preferences-commun";
import { ecrirePreferences, fichierPreferences, preferences } from "../src/preferences";
import { lirePlafond, PLAFOND_MODELE_DEFAUT } from "../src/claude/plafond";
import { plafondDuPoste, peutDepenser } from "../src/couts-commun";
import { voixParDefaut } from "../src/voix/gratuite";
import { avecPrononciations } from "../src/voix/prononciation-pure";
import { choisirMoteur, envDuRendu } from "../src/rendu/choix-moteur";
import { dossierDesFilms } from "../src/chemins";
import { cleElevenLabs } from "../src/voix/voix";

const poser = (p: Preferences) => brancherPreferences(() => p);
afterEach(() => brancherPreferences(preferencesDuDisque));
import { preferencesDuDisque } from "../src/preferences";

describe("lecture et écriture", () => {
  test("lecture tolérante : un champ abîmé retombe sur le défaut, les autres restent", () => {
    expect(lirePreferences({ rendu: "turbo", voix: { moteur: "mac", voix: "Audrey" }, plafonds: { modele: -1, musique: 1 }, inconnu: 1 }))
      .toEqual({ voix: { moteur: "mac", voix: "Audrey" }, plafonds: { musique: 1 } });
    expect(lirePreferences("n'importe quoi")).toEqual({});
  });
  test("écriture stricte : une valeur invalide est refusée, null remet le défaut, le reste ne bouge pas", () => {
    const p: Preferences = { rendu: "serveur", plafonds: { modele: 5, images: 1 } };
    expect(appliquerPreferences(p, { plafonds: { modele: null, musique: 0 } })).toEqual({ rendu: "serveur", plafonds: { images: 1, musique: 0 } });
    expect(appliquerPreferences(p, { rendu: null })).toEqual({ plafonds: { modele: 5, images: 1 } });
    for (const mauvais of [{ rendu: "turbo" }, { plafonds: { modele: "3" } }, { plafonds: { modele: PLAFOND_MAX + 1 } }, { plafonds: { voix: 1 } }, { voix: { moteur: "x", voix: "y" } },
      { langue: "de" }, { prononciations: [["a"]] }, { prononciations: [["a\nb", "c"]] }, { prononciations: [["a=b", "c"]] }, { films: "/etc" }, null]) {
      expect(() => appliquerPreferences(p, mauvais)).toThrow();
    }
  });
  test("prononciations : nettoyées, la dernière d'un même mot gagne", () => {
    expect(appliquerPreferences({}, { prononciations: [[" SaaS ", " sasse"], ["saas", "sass"], ["n8n", "n huit n"]] }).prononciations).toEqual([["saas", "sass"], ["n8n", "n huit n"]]);
  });
  test("disque : relu à chaque appel, sans redémarrer ; ignoré par les tests sans MS_PREFERENCES", () => {
    expect(preferences()).toEqual({});
    const f = join(mkdtempSync(join(tmpdir(), "pref-")), "preferences.json");
    process.env.MS_PREFERENCES = f;
    try {
      expect(fichierPreferences()).toBe(f);
      ecrirePreferences({ rendu: "serveur" });
      expect(preferences()).toEqual({ rendu: "serveur" });
      writeFileSync(f, JSON.stringify({ plafonds: { modele: 7 } }));
      expect(preferences().plafonds?.modele).toBe(7);
      writeFileSync(f, "{abîmé");
      expect(preferences()).toEqual({});
      ecrirePreferences({ langue: "en" });
      expect(JSON.parse(readFileSync(f, "utf8"))).toEqual({ langue: "en" });
    } finally { delete process.env.MS_PREFERENCES; }
  });
});

describe("effet sur le moteur", () => {
  test("plafond du modèle : film, puis variable, puis préférence, puis défaut ; 0 = sans plafond", () => {
    poser({ plafonds: { modele: 6 } });
    expect(lirePlafond({ plafondModele: 1 }, "3")).toBe(1);
    expect(lirePlafond(null, "3")).toBe(3);
    expect(lirePlafond(null)).toBe(6);
    poser({});
    expect(lirePlafond(null)).toBe(PLAFOND_MODELE_DEFAUT);
  });
  test("plafonds de musique et d'images ; 0 = sans plafond", () => {
    poser({ plafonds: { images: 0 } });
    expect(plafondDuPoste("musique")).toEqual({ max: 0.25, devise: "USD" });
    expect(plafondDuPoste("images")).toBeNull();
    expect(peutDepenser({ postes: [] }, "images", 40)).toBe(true);
    expect(peutDepenser({ postes: [] }, "musique", 0.3)).toBe(false);
    poser({ plafonds: { musique: 1 } });
    expect(peutDepenser({ postes: [] }, "musique", 0.3)).toBe(true);
  });
  test("voix par défaut", () => {
    poser({ voix: { moteur: "mac", voix: "Audrey" } });
    expect(voixParDefaut("darwin")).toEqual({ moteur: "mac", voix: "Audrey" });
    // Une voix du Mac réglée ailleurs n'existe pas sous Windows.
    expect(voixParDefaut("win32").moteur).toBe("gratuite");
  });
  test("prononciations : celles de l'utilisateur remplacent celles fournies pour le même mot", () => {
    poser({ prononciations: [["saas", "esse a a esse"], ["n8n", "n huit n"]] });
    expect(avecPrononciations([["SaaS", "Sass"], ["freelance", "free lance"]])).toEqual([["saas", "esse a a esse"], ["n8n", "n huit n"], ["freelance", "free lance"]]);
  });
  test("moteur de rendu : la préférence remplace celui de l'app, l'option garde la main", () => {
    const app = { MS_MOTEUR_RENDU: "web", MS_NAVIGATEUR: "electron", MS_BUREAU: "x" };
    poser({ rendu: "serveur" });
    expect(choisirMoteur({}, envDuRendu(app)).moteur).toBe("serveur");
    expect(choisirMoteur({ moteur: "web" }, envDuRendu(app)).moteur).toBe("web");
    poser({});
    expect(choisirMoteur({}, envDuRendu(app))).toEqual({ moteur: "web", navigateur: "electron", secours: true });
  });
  test("dossier des films : celui choisi dans l'app, s'il existe encore", () => {
    const d = mkdtempSync(join(tmpdir(), "donnees-"));
    const ailleurs = mkdtempSync(join(tmpdir(), "films-"));
    expect(dossierDesFilms({}, d)).toBe(join(d, "films"));
    writeFileSync(join(d, "dossier-films.txt"), `${ailleurs}\n`);
    expect(dossierDesFilms({}, d)).toBe(ailleurs);
    writeFileSync(join(d, "dossier-films.txt"), "/disque/debranche");
    expect(dossierDesFilms({}, d)).toBe(join(d, "films"));
    writeFileSync(join(d, "dossier-films.txt"), "relatif");
    expect(dossierDesFilms({}, d)).toBe(join(d, "films"));
  });
  test("clé ElevenLabs : celle saisie dans l'app marche en version publique, jamais celle d'un .env", () => {
    expect(cleElevenLabs({ MS_APP_PUBLIQUE: "1", ELEVENLABS_API_KEY: "du-env" })).toBeNull();
    expect(cleElevenLabs({ MS_APP_PUBLIQUE: "1", MS_CLE_ELEVENLABS: "saisie" })).toBe("saisie");
    expect(cleElevenLabs({ ELEVENLABS_API_KEY: "du-env" })).toBe("du-env");
  });
});
