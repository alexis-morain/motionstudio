// Doublage d'un film (lot 3.3) : copie traduite (doublerFilm), voix de la langue choisie sur le Mac (ou ElevenLabs
// multilingue), synthèse des voix et contrôle de mise en page des textes traduits. Le rendu reste à lancer.
import { existsSync } from "node:fs";
import type { Film } from "../film/schema";
import { doublerFilm, type Appel } from "./doubler";
import { langueDepuis, LANGUES, lireVoixsMacDetail, voixPourLangue, type Langue } from "./langue";

export const dossierDouble = (dossier: string, langue: Langue) => `${dossier.replace(/\/+$/, "")}-${langue}`;

export async function doubler(dossier: string, code: string, options: { appel?: Appel; voixOff?: Film["voixOff"]; controler?: boolean } = {}) {
  const langue = langueDepuis(code);
  if (!langue) throw new Error(`langue « ${code} » : ${Object.keys(LANGUES).join(", ")}`);
  const cible = dossierDouble(dossier, langue);
  if (existsSync(cible)) throw new Error(`${cible} existe déjà`);
  const source = JSON.parse(await Bun.file(`${dossier}/storyboard.json`).text()) as Film;
  let voixOff = options.voixOff;
  if (voixOff === undefined && source.voixOff) {
    const sortie = Bun.spawnSync(["say", "-v", "?"]).stdout.toString();
    const choisie = voixPourLangue(langue, lireVoixsMacDetail(sortie), source.voixOff);
    if (!choisie) throw new Error(`aucune voix ${LANGUES[langue].nom} sur ce Mac : en télécharger une (Réglages > Accessibilité > Contenu énoncé) ou utiliser ElevenLabs`);
    voixOff = { moteur: choisie.moteur, voix: choisie.voix };
  }
  await doublerFilm(dossier, cible, langue, options.appel, voixOff !== undefined ? { voixOff } : {});
  console.log(`doublage : ${cible} (${LANGUES[langue].nom}${voixOff ? `, voix ${voixOff.voix}` : ""})`);
  if (voixOff) {
    const { voixDuFilm } = await import("../voix/voix");
    const { synthetisees } = await voixDuFilm(cible);
    console.log(`  voix : ${synthetisees} synthétisée(s)`);
  }
  if (options.controler !== false) {
    const { controlerDossier, messagesLint } = await import("../rendu/lint");
    const defauts = messagesLint(await controlerDossier(cible));
    for (const m of defauts) console.log(`  attention, ${m}`);
    if (!defauts.length) console.log("  mise en page : aucun défaut");
  }
  return cible;
}
