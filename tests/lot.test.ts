import { describe, expect, test } from "bun:test";
import { lireLot, nomDepuisUrl, rapportCsv } from "../src/lot";

describe("fichier de lot", () => {
  test("une ligne par film : url, nom facultatif, brief facultatif ; commentaires et lignes vides ignorés", () => {
    const texte = `# films de décembre
https://saasradar.fr
https://morain.fr ; morain-offre ; CTA : Réservez un appel sur morain.fr

https://apercu.morain.fr/2p-renovations-sarl-aigle-aqkigxff/ ;; Maquette d'artisan, CTA téléphone`;
    expect(lireLot(texte)).toEqual([
      { url: "https://saasradar.fr", nom: "saasradar-fr", brief: "" },
      { url: "https://morain.fr", nom: "morain-offre", brief: "CTA : Réservez un appel sur morain.fr" },
      { url: "https://apercu.morain.fr/2p-renovations-sarl-aigle-aqkigxff/", nom: "apercu-morain-fr-2p-renovations-sarl-aigle-aqkigxff", brief: "Maquette d'artisan, CTA téléphone" },
    ]);
  });

  test("refuse une ligne qui n'est pas une URL", () => {
    expect(() => lireLot("saasradar.fr")).toThrow(/ligne 1/);
  });

  test("deux lignes au même nom sont distinguées", () => {
    expect(lireLot("https://a.fr\nhttps://a.fr").map((l) => l.nom)).toEqual(["a-fr", "a-fr-2"]);
  });

  test("nom tiré de l'URL : hôte et chemin, sans www", () => {
    expect(nomDepuisUrl("https://www.Exemple.fr/Page/Deux/?x=1")).toBe("exemple-fr-page-deux");
  });
});

describe("rapport", () => {
  test("CSV avec en-tête, valeurs échappées", () => {
    const csv = rapportCsv([
      { nom: "a", url: "https://a.fr", statut: "ok", duree: 24.1, secondes: 80, fichier: "/x/a/film.mp4", erreur: "" },
      { nom: "b", url: "https://b.fr", statut: "échec", duree: null, secondes: 12, fichier: "", erreur: 'page "introuvable"; 404' },
    ]);
    expect(csv.split("\n")).toEqual([
      "nom;url;statut;duree_film_s;temps_s;fichier;erreur",
      "a;https://a.fr;ok;24.1;80;/x/a/film.mp4;",
      'b;https://b.fr;échec;;12;;"page ""introuvable""; 404"',
    ]);
  });
});
