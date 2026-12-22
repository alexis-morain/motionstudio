// Images et plans générés d'un projet sur l'interface de stockage (lot 0.5) : le pendant de genererPourScene
// (src/medias/integrer.ts) pour le studio web. Toujours par le service (crédits) : le navigateur n'a ni treg ni clé.
// Mêmes règles que sur le Mac : prompt tiré de la scène et de la charte, candidats rangés par empreinte et jamais
// écrasés, plafond de 0,50 € par film vérifié AVANT l'appel sur couts.json, coût noté, liste dans generes.json, choix
// d'un candidat dans le storyboard. Pur : navigateur et Bun (réencodage d'un plan injecté).
import { verifierPlafond } from "../couts-commun";
import { preparerFilm, sansCodes } from "../film/preparation";
import type { Film } from "../film/schema";
import { cleDuJour, type ClientMediasService } from "../fournisseurs/client-service";
import { coutImagesUsd, coutPlanUsd, dureePlanDeScene, IMAGES_PAR_APPEL_MAX, type FormatMedia } from "../fournisseurs/medias-commun";
import { lireCoutsProjet, noterCoutProjet } from "../stockage/couts";
import { lireJson, verifierChemin, type Stockage } from "../stockage/stockage";
import { storyboardMarkdown } from "../storyboard/markdown";
import { appliquerCandidat, charteDe, intentionDe, promptMedia, type Generes } from "./prompt-media";

// Même taux que le moteur (src/medias/fournisseur.ts, TAUX_USD_EUR) : le plafond reste prudent.
export const TAUX_USD_EUR_WEB = 0.92;
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function sha1(texte: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(texte)));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Même empreinte que le Mac (empreinteMedia, node:crypto) : un projet passe de l'un à l'autre sans doublon. */
export async function empreinteMediaWeb(type: "image" | "plan", prompt: string, format: FormatMedia, duree = 0): Promise<string> {
  return (await sha1(`${type}|${format}|${duree}|${prompt.trim()}`)).slice(0, 12);
}

async function prochainIndiceProjet(s: Stockage, nom: string, dossier: string, emp: string): Promise<number> {
  let max = 0;
  const motif = new RegExp(`^${dossier}/${emp}-(\\d+)\\.`);
  for (const f of await s.lister(nom)) {
    const m = motif.exec(f.chemin);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

export type OptionsMediasProjet = {
  client: ClientMediasService;
  /** Plan brut → MP4 à images clés serrées (navigateur : Mediabunny, src/web/convertir-video.ts). Absent : gardé tel quel. */
  reencoder?: (brut: Blob) => Promise<Blob>;
  n?: number;
};

/** Candidats d'une scène image (type « image ») ou vidéo (type « plan »), d'index `index` (à partir de 0). */
export async function genererPourSceneProjet(s: Stockage, nom: string, index: number, type: "image" | "plan", o: OptionsMediasProjet & { intention?: string }) {
  const brut = await lireJson<Film>(s, nom, "storyboard.json");
  if (!brut) throw new Error("pas de storyboard dans ce projet");
  const etude = await lireJson<{ ton?: string }>(s, nom, "etude.json") ?? {};
  const intention = o.intention?.trim() || intentionDe(brut, index);
  const format = (brut.format ?? "16:9") as FormatMedia;
  const charte = charteDe(brut, etude.ton);
  const n = o.n ?? 3;
  const prompt = promptMedia({ intention, charte, format, type });
  const fichiers: string[] = [];
  if (type === "image") {
    // Refus avant l'appel, au prix direct (Gemini Nano Banana 3), comme le moteur en version publique.
    verifierPlafond(await lireCoutsProjet(s, nom), "images", coutImagesUsd(n) * TAUX_USD_EUR_WEB);
    const emp = await empreinteMediaWeb("image", prompt, format);
    const depuis = await prochainIndiceProjet(s, nom, "images/generees", emp);
    let cout = 0;
    let modele = "";
    for (let fait = 0; fait < n; ) {
      const lot = Math.min(IMAGES_PAR_APPEL_MAX, n - fait);
      const r = await o.client.images({ prompt, format, n: lot, idempotence: cleDuJour(`images-${emp}-${depuis + fait}-${lot}`) });
      for (const i of r.images) {
        const chemin = verifierChemin(`images/generees/${emp}-${depuis + fichiers.length}.${EXTENSIONS[i.mime] ?? "jpg"}`);
        await s.ecrire(nom, chemin, new Blob([i.octets as BlobPart], { type: i.mime }));
        fichiers.push(chemin);
      }
      cout += r.cout;
      modele = r.modele;
      fait += lot;
    }
    await noterCoutProjet(s, nom, { quoi: `${fichiers.length} image(s) : ${intention.slice(0, 60)}`, poste: "images", fournisseur: `service:${modele}`, cout: cout * TAUX_USD_EUR_WEB, devise: "EUR" });
  } else {
    const duree = dureePlanDeScene(brut.scenes[index]?.duree);
    verifierPlafond(await lireCoutsProjet(s, nom), "images", coutPlanUsd(duree) * n * TAUX_USD_EUR_WEB);
    const emp = await empreinteMediaWeb("plan", prompt, format, duree);
    const depuis = await prochainIndiceProjet(s, nom, "videos/generees", emp);
    for (let k = 0; k < n; k++) {
      const r = await o.client.plan({ prompt, format, duree, idempotence: cleDuJour(`plan-${emp}-${depuis + k}`) });
      const video = new Blob([r.octets as BlobPart], { type: "video/mp4" });
      const chemin = verifierChemin(`videos/generees/${emp}-${depuis + k}.mp4`);
      await s.ecrire(nom, chemin, o.reencoder ? await o.reencoder(video) : video);
      fichiers.push(chemin);
      // Chaque plan est payé dès qu'il arrive : noté tout de suite (un plan suivant peut échouer).
      await noterCoutProjet(s, nom, { quoi: `1 plan de ${duree} s : ${intention.slice(0, 60)}`, poste: "images", fournisseur: `service:${r.modele}`, cout: r.cout * TAUX_USD_EUR_WEB, devise: "EUR" });
    }
  }
  const generes = await lireJson<Generes>(s, nom, "generes.json") ?? {};
  await s.ecrire(nom, "generes.json", JSON.stringify({ ...generes, [String(index)]: { type, fichiers, prompt, date: new Date().toISOString() } }, null, 2));
  return { fichiers, prompt };
}

/** Le candidat devient l'image (ou la vidéo) de la scène `index` ; il doit être un fichier du projet. */
export async function choisirCandidatProjet(s: Stockage, nom: string, index: number, chemin: string): Promise<Film> {
  const propre = verifierChemin(chemin);
  if (!(await s.lire(nom, propre))) throw new Error(`candidat introuvable dans le projet : ${chemin}`);
  const sb = await lireJson<{ scenes: { type: string }[] }>(s, nom, "storyboard.json");
  if (!sb) throw new Error("pas de storyboard dans ce projet");
  const { film, ajustements } = preparerFilm(appliquerCandidat(sb, index, propre));
  const propreFilm = sansCodes(film);
  await s.ecrire(nom, "storyboard.json", JSON.stringify(propreFilm, null, 2));
  await s.ecrire(nom, "STORYBOARD.md", storyboardMarkdown(propreFilm, ajustements));
  return propreFilm;
}
