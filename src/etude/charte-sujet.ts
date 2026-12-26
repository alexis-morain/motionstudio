// Charte selon le sujet, pour un projet sans site (lot 2.3) : Claude propose palette, charte enrichie, police Google et
// ton d'après le titre et le brief ; la proposition est validée (schéma da du film, contrastes) avant d'entrer dans
// etude.json. Faite une fois par projet (`charteSujet`), gardée quand l'étude sans site est réécrite.
import { sujetDeLEtude } from "./article";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Etude } from "./etudier";
import { appelerEtNoter, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { validerCharte } from "./charte-validation";
export { validerCharte, type PropositionCharte } from "./charte-validation";
export { consigneCharte } from "../prompts/charte";

type Telecharger = (famille: string, dossier: string) => Promise<{ police: Etude["police"]; source: Etude["policeSource"] }>;

export async function charteDuSujet(dossier: string, appel: Claude | AppelTexte, telecharger?: Telecharger): Promise<Etude> {
  const claude = commeClaude(appel);
  const fichier = join(dossier, "etude.json");
  const etude: Etude = JSON.parse(readFileSync(fichier, "utf8"));
  let derniere = "";
  for (let essai = 1; essai <= 3; essai++) {
    let brut: unknown;
    try {
      const { extraireJson } = await import("../storyboard/generer");
      const texte = await appelerEtNoter(claude, "charte", { titre: etude.titre, brief: sujetDeLEtude(etude), ...(derniere ? { refus: derniere } : {}) },
        { dossier, quoi: `charte du sujet (essai ${essai})` });
      brut = extraireJson(texte);
    } catch (e) {
      if (estDefinitive(e)) throw e;
      brut = null; derniere = String((e as Error).message);
    }
    if (brut !== null) {
      const { charte, erreurs } = validerCharte(brut);
      if (charte && !erreurs.length) {
        const { police: famille, ton, fond, texte, accent, ...enrichie } = charte;
        // Figtree est la police de repli, déjà dans le projet : pas de téléchargement.
        const charger = telecharger ?? (async (f: string, d: string) => (await import("./etudier")).telechargerPolice(f === "Figtree" ? "" : f, [], d));
        const { police, source } = await charger(famille, dossier);
        const pret: Etude = { ...etude, palette: { fond, texte, accent }, charte: enrichie, police, policeSource: source, ton, charteSujet: true };
        writeFileSync(fichier, JSON.stringify(pret, null, 2));
        console.log(`charte du sujet : ${fond} / ${texte} / ${accent}, police ${police?.famille} (${source}), ton : ${ton}`);
        return pret;
      }
      derniere = erreurs.join(" ; ");
    }
    console.log(`  charte, essai ${essai} refusé : ${derniere.slice(0, 200)}`);
  }
  console.log(`  charte du sujet impossible (${derniere.slice(0, 200)}) : charte par défaut gardée`);
  return etude;
}
