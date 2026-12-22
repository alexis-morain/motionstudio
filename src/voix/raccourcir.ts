// Voix off plus longues que la durée visée (premier usage, défaut 4 : 39,1 s pour 30). Après la synthèse, quand la
// durée réelle dépasse la fourchette de plus de 10 %, les voix les plus longues sont raccourcies par Claude (route
// « retouche », une passe), puis resynthétisées. Seul le texte de la voix change ; une réponse plus longue que le nombre
// de mots visé, ou qui porte un mot banni ou un chiffre absent des sources, est ignorée.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DUREE_MIN, dureeFilmImages, FPS, type Film } from "../film/schema";
import { cibleDuree, lireDuree } from "../modeles";
import { preparerFilm, sansCodes } from "../rendu/preparer";
import { chiffresNonSources, debitVoix, motsBannis, motsDeVoix } from "../storyboard/controles";
import { extraireJson, storyboardMarkdown } from "../storyboard/generer";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";

export const DEPASSEMENT = 1.1;
// Une voix ne perd pas plus de 40 % de ses mots : au-delà, elle ne dit plus rien.
const COUPE_MAX = 0.4;
// Une voix de 8 mots ou moins est déjà courte : la durée vient alors du nombre de scènes (structure.ts).
const MOTS_MIN = 8;

export type VoixACouper = { index: number; mots: number; motsVises: number };

// Secondes que gagnerait la coupe, au mieux : chaque scène garde son minimum et sa voix raccourcie + 0,6 s.
export function gainEstime(f: Film, choix: VoixACouper[]): number {
  return choix.reduce((total, c) => {
    const s = f.scenes[c.index];
    const voix = (s.voix?.duree ?? c.mots / debitVoix(f.voixOff)) * (c.motsVises / c.mots);
    return total + Math.max(0, s.duree - Math.max(DUREE_MIN[s.type], Math.ceil((voix + 0.6) * 10) / 10));
  }, 0);
}

// Voix à raccourcir, les plus longues d'abord, jusqu'à couvrir les secondes en trop (durée réelle moins la borne haute).
export function voixARaccourcir(f: Film, reelle: number, [, max]: [number, number]): VoixACouper[] {
  if (reelle <= max * DEPASSEMENT + 1e-9) return [];
  const debit = debitVoix(f.voixOff);
  let reste = reelle - max;
  const parlees = f.scenes.map((s, index) => ({ index, texte: s.voix?.texte ?? "", duree: s.voix?.duree ?? 0 }))
    .filter((x) => x.texte).sort((a, b) => b.duree - a.duree || motsDeVoix(b.texte) - motsDeVoix(a.texte));
  const choix: VoixACouper[] = [];
  for (const x of parlees) {
    if (reste <= 0) break;
    const mots = motsDeVoix(x.texte);
    const enMoins = Math.min(Math.floor(mots * COUPE_MAX), mots - MOTS_MIN, Math.ceil(reste * debit));
    if (enMoins < 1) continue;
    choix.push({ index: x.index, mots, motsVises: mots - enMoins });
    reste -= enMoins / debit;
  }
  return choix;
}

const demandeDeCoupe = (motsVises: number, mots: number) =>
  `Raccourcis seulement le texte de la voix off (champ voix.texte) : ${motsVises} mots au plus (il en a ${mots}). Même sens, ` +
  `phrases simples pour l'oreille, rien d'inventé. Ne change aucun autre champ de la scène.`;

export type OptionsRaccourcir = {
  appel?: Claude | AppelTexte;
  // Synthèse des voix (par défaut voixDuFilm) : rend le film avec les nouvelles durées.
  synthese?: (dossier: string) => Promise<Film>;
  // Durée réelle connue (après la synthèse) ; sinon calculée sur le storyboard.
  reelle?: number;
  journal?: (m: string) => void;
};

export async function raccourcirVoix(dossier: string, o: OptionsRaccourcir = {}): Promise<{ avant: number; apres: number; retouchees: number[] } | null> {
  const lire = (n: string) => (existsSync(join(dossier, n)) ? JSON.parse(readFileSync(join(dossier, n), "utf8")) : {});
  const projet = lire("projet.json");
  const etude = lire("etude.json");
  const { film: f } = preparerFilm(lire("storyboard.json"));
  const cible = cibleDuree(projet.modele ?? "lancement", lireDuree(projet.duree));
  const avant = o.reelle ?? dureeFilmImages(f) / FPS;
  const choix = voixARaccourcir(f, avant, cible);
  const journal = o.journal ?? ((m: string) => console.log(m));
  if (!choix.length && avant <= cible[1] * DEPASSEMENT + 1e-9) return null;
  // Voix déjà courtes : même coupées au mieux, le film resterait au-dessus de la durée visée. La passe ferait des
  // appels sans effet (test-voix-court : 5 appels, 32,2 → 31,4 s) ; la durée vient du nombre de scènes (structure.ts).
  const gain = gainEstime(f, choix);
  // Marge de 0,5 s : l'estimation est arrondie au dixième par scène, une passe qui finit juste au-dessus reste utile.
  if (avant - gain > cible[1] + 0.5) {
    journal(`voix : déjà courtes (au mieux ${gain.toFixed(1)} s de gagnées sur ${(avant - cible[1]).toFixed(1)} à perdre) : voix gardées`);
    return null;
  }
  journal(`voix : film de ${avant.toFixed(1)} s pour ${cible[0]} à ${cible[1]} s, ${choix.length} voix à raccourcir`);
  const claude = commeClaude(o.appel ?? choisirClaude(dossier));
  const sources = `${etude.texteSource ?? ""} ${etude.titre ?? ""} ${etude.description ?? ""} ${projet.brief ?? ""}`;
  let courant = f;
  const retouchees: number[] = [];
  for (const c of choix) {
    try {
      const texte = await appelerEtNoter(claude, "retouche", { film: courant, index: c.index, demande: demandeDeCoupe(c.motsVises, c.mots), sources },
        { dossier, quoi: `voix de la scène ${c.index + 1} raccourcie` });
      const nouvelle = String((extraireJson(texte) as { voix?: { texte?: unknown } }).voix?.texte ?? "").trim();
      const n = motsDeVoix(nouvelle);
      const seule = { ...courant, scenes: [{ type: "accroche", duree: 3, lignes: [nouvelle] }] } as Film;
      const refus = !nouvelle ? "réponse sans voix" : n > c.motsVises + 1 ? `${n} mots pour ${c.motsVises} visés`
        : motsBannis(seule).length ? "mot banni" : chiffresNonSources(seule, sources).length ? "chiffre absent des sources" : "";
      if (refus) { journal(`  scène ${c.index + 1} : voix gardée (${refus})`); continue; }
      courant = { ...courant, scenes: courant.scenes.map((s, k) => (k === c.index ? { ...s, voix: { texte: nouvelle } } : s)) } as Film;
      retouchees.push(c.index);
      journal(`  scène ${c.index + 1} : ${c.mots} → ${n} mots`);
    } catch (e) {
      if (estDefinitive(e)) throw e;
      journal(`  scène ${c.index + 1} : voix gardée (${String((e as Error)?.message ?? e).slice(0, 160)})`);
    }
  }
  if (!retouchees.length) return { avant, apres: avant, retouchees };
  const { film: g, ajustements } = preparerFilm(courant);
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sansCodes(g), null, 2));
  writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(g, ajustements));
  const synthese = o.synthese ?? (async (d: string) => (await import("./voix")).voixDuFilm(d).then((r) => r.film));
  const apres = dureeFilmImages(await synthese(dossier)) / FPS;
  journal(`voix : film de ${avant.toFixed(1)} s → ${apres.toFixed(1)} s`);
  return { avant, apres, retouchees };
}
