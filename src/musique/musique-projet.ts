// Musique générée d'un projet sur l'interface de stockage (lot 0.5) : le pendant de poserMusiqueGeneree
// (src/musique/integrer.ts) pour le studio web. Toujours par le service (Lyria par l'API Gemini, crédits). Mêmes règles
// que sur le Mac : modèle choisi par la durée, morceau brut gardé par empreinte (durée arrondie, humeur, prompt), plafond
// de 0,25 $ par film vérifié AVANT l'appel, coût noté, coupe à la durée du film avec fondu, coupes du film recalées sur
// les temps forts (attaques et sections), storyboard qui désigne la musique. Pur : décodage et coupe injectés
// (navigateur : Web Audio, src/web/audio.ts ; tests : ffmpeg).
import { verifierPlafond } from "../couts-commun";
import { dureeFilmImages, FPS, TRANSITION_IMAGES, type Film } from "../film/schema";
import { cleDuJour, type ClientMediasService } from "../fournisseurs/client-service";
import { coutMusiqueUsd, modeleMusique } from "../fournisseurs/medias-commun";
import { lireCoutsProjet, noterCoutProjet } from "../stockage/couts";
import { lireJson, type Stockage } from "../stockage/stockage";
import { bornesCalage, CREDIT_LYRIA_SERVICE, FONDU_SORTIE, lireSections, promptMusique } from "./musique-commun";
import { caler, detecterAttaques, fusionnerTempsForts, HZ } from "./temps-forts-pur";

export type OptionsMusiqueProjet = {
  client: ClientMediasService;
  /** Morceau brut → coupé à `duree` s avec un fondu de sortie de `fondu` s (WAV). */
  couper: (brut: Blob, duree: number, fondu: number) => Promise<Blob>;
  /** PCM mono à `hz` Hz, pour les temps forts. */
  pcm: (audio: Blob, hz: number) => Promise<Float32Array>;
};

async function sha1(texte: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(texte)));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Même empreinte que le Mac (empreinteMusique, node:crypto). */
export async function empreinteMusiqueWeb(dureeS: number, humeur: string, prompt: string): Promise<string> {
  return (await sha1(`${Math.round(dureeS)}|${humeur.trim().toLowerCase()}|${prompt.trim()}`)).slice(0, 12);
}

/** Ce que coûtera la musique du film (crédits du service), 0 si le morceau est déjà là. */
export async function musiqueAFaireProjet(s: Stockage, nom: string, demande: { humeur: string; prompt?: string }): Promise<{ credits: number }> {
  const f = await lireJson<Film>(s, nom, "storyboard.json");
  if (!f) return { credits: 0 };
  const dureeS = dureeFilmImages(f) / FPS;
  const prompt = demande.prompt?.trim() || promptMusique({ humeur: demande.humeur, dureeS, nbScenes: f.scenes.length });
  const emp = await empreinteMusiqueWeb(dureeS, demande.humeur, prompt);
  return { credits: (await s.lire(nom, `musique/${emp}.brut.mp3`)) ? 0 : 1 };
}

async function musiqueDuProjet(s: Stockage, nom: string, demande: { humeur: string; prompt?: string }, o: OptionsMusiqueProjet) {
  const f = await lireJson<Film>(s, nom, "storyboard.json");
  if (!f) throw new Error("pas de storyboard dans ce projet");
  const images = dureeFilmImages(f);
  const dureeS = images / FPS;
  const modele = modeleMusique(dureeS);
  const prompt = demande.prompt?.trim() || promptMusique({ humeur: demande.humeur, dureeS, nbScenes: f.scenes.length });
  const emp = await empreinteMusiqueWeb(dureeS, demande.humeur, prompt);
  const brut = `musique/${emp}.brut.mp3`;
  const final = `musique/${emp}-${images}.wav`;
  let sections = await lireJson<number[]>(s, nom, `musique/${emp}.sections.json`) ?? [];
  let morceau = await s.lire(nom, brut);
  if (!morceau) {
    verifierPlafond(await lireCoutsProjet(s, nom), "musique", coutMusiqueUsd(modele)); // refus avant l'appel
    const r = await o.client.musique({ prompt, duree: Math.round(dureeS * 100) / 100, idempotence: cleDuJour(`musique-${emp}-${Math.round(dureeS)}`) });
    morceau = new Blob([r.octets as BlobPart], { type: r.mime });
    await s.ecrire(nom, brut, morceau);
    await noterCoutProjet(s, nom, { quoi: `musique ${Math.round(dureeS)} s, ${demande.humeur}`, poste: "musique", fournisseur: `service:${r.modele}`, cout: r.cout, devise: "USD" });
    sections = lireSections(r.texte);
    await s.ecrire(nom, `musique/${emp}.sections.json`, JSON.stringify(sections));
  }
  if (!(await s.lire(nom, final))) await s.ecrire(nom, final, await o.couper(morceau, dureeS, FONDU_SORTIE));
  return { chemin: final, sections, morceau };
}

/** Musique générée posée dans le projet : les voix doivent être faites (elles fixent les durées). */
export async function poserMusiqueProjet(s: Stockage, nom: string, demande: { humeur: string; prompt?: string }, o: OptionsMusiqueProjet) {
  const avant = await lireJson<Film>(s, nom, "storyboard.json");
  if (!avant) throw new Error("pas de storyboard dans ce projet");
  if (avant.scenes.some((sc) => sc.voix?.texte && !sc.voix.fichier)) throw new Error("génère d'abord les voix : elles fixent la durée des scènes");
  const m1 = await musiqueDuProjet(s, nom, demande, o);
  const tf = fusionnerTempsForts(detecterAttaques(await o.pcm(m1.morceau, HZ), HZ), m1.sections);
  const durees = caler(avant.scenes.map((sc) => sc.duree), tf, avant.scenes.map(bornesCalage), FPS, TRANSITION_IMAGES);
  const calees = durees.filter((d, i) => Math.abs(d - avant.scenes[i].duree) > 1e-6).length;
  await s.ecrire(nom, "storyboard.json", JSON.stringify({ ...avant, scenes: avant.scenes.map((sc, i) => ({ ...sc, duree: durees[i] })) }, null, 2));
  // Même durée totale : la musique coupée reste valable (aucun nouvel appel, cache par empreinte).
  const m = await musiqueDuProjet(s, nom, demande, o);
  // Comme sur le Mac (integrer.ts) : seule la musique est ajoutée, les durées calées ne sont pas retouchées (une
  // préparation qui les changerait ferait d'un morceau coupé juste un morceau trop court).
  const sb = await lireJson<Film>(s, nom, "storyboard.json");
  await s.ecrire(nom, "storyboard.json", JSON.stringify({ ...sb, musique: { chemin: m.chemin, credit: CREDIT_LYRIA_SERVICE } }, null, 2));
  return { chemin: m.chemin, credit: CREDIT_LYRIA_SERVICE, calees };
}
