// Film d'essai en anglais (lot 1.4) : le film court (police, voix), avec des textes anglais et plusieurs types de
// scènes, voix off, bruitages et sous-titres réglés, et un contrôle de mise en page à jour avec un défaut sur la scène 2.
// Son contenu est anglais : un texte français vu dans le studio en anglais vient alors de l'interface.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { preparerFilm } from "../../src/film/preparation";
import { empreinteFilm } from "../../src/rendu/lint";
import { filmCourt } from "./film-court";

export function filmAnglais(dossier: string): string {
  filmCourt(dossier);
  const sb = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
  sb.voixOff = { moteur: "mac", voix: "Samantha" };
  sb.bruitages = true;
  sb.sousTitres = true;
  sb.scenes = [
    { type: "accroche", duree: 2.5, lignes: ["Your desk, finally tidy"], voix: { texte: "Your desk, finally tidy", fichier: "voix/01.wav", duree: 1.5 } },
    { type: "points", duree: 5, points: [{ titre: "Fast setup", detail: "Ready in two minutes" }, { titre: "Quiet motor", detail: "Under 40 decibels" }] },
    { type: "chiffre", duree: 3, valeur: "40", legende: "decibels at full speed" },
    { type: "etapes", duree: 5, titre: "How it works", etapes: [{ titre: "Unbox", icone: "coche" }, { titre: "Plug in", icone: "recherche" }] },
    { type: "fin", duree: 4, marque: "Bright Desk", phrase: "Stand up for yourself.", cta: "brightdesk.com" },
  ];
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sb));
  writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "", titre: "Bright Desk", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e" }, images: [] }));
  writeFileSync(join(dossier, "projet.json"), JSON.stringify({ sansSite: true, titre: "Bright Desk", brief: "A standing desk for small offices.", langue: "en" }));
  const { film } = preparerFilm(sb);
  writeFileSync(join(dossier, "lint.json"), JSON.stringify({ date: new Date().toISOString(), format: "16:9", empreinte: empreinteFilm(film),
    scenes: [{ scene: 2, image: 100, defauts: [{ regle: "hors-cadre", texte: "Fast setup", cote: "droite", depassement: 30 }] }] }));
  return dossier;
}
