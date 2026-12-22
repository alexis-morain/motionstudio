// Fournisseurs directs des médias générés (lot 0.5), partie pure partagée par le Worker (service/src/medias.ts), le
// moteur (src/musique/fournisseur.ts, src/medias/fournisseur.ts) et le studio web : prix relevés (prix-medias.json),
// crédits, bornes des demandes, corps des requêtes et lecture des réponses. Sans disque ni process.env.
//   musique  Lyria par l'API Gemini, Interactions (POST /v1beta/interactions, Api-Revision 2026-05-20)
//   images   Gemini Nano Banana 3 (stable), même API, réponse en JPEG 1K
//   plans    Seedance 1 lite sur Replicate (POST /v1/models/bytedance/seedance-1-lite/predictions), 480p
import prix from "./prix-medias.json";

export type FormatMedia = "16:9" | "4:5" | "1:1" | "9:16";
export const FORMATS_MEDIA: readonly FormatMedia[] = ["16:9", "4:5", "1:1", "9:16"];

export type ModeleMusique = keyof typeof prix.musique.modeles;
export const MODELE_IMAGE = "gemini-nano-banana-3";
export const MODELE_PLAN = "bytedance/seedance-1-lite";
export const RESOLUTION_PLAN = "480p";
export const API_REVISION_GEMINI = "2026-05-20";

export const PROMPT_MEDIA_MAX = 2000;
export const IMAGES_PAR_APPEL_MAX = 3;
export const DUREE_MUSIQUE_MIN = 5;
export const DUREE_MUSIQUE_MAX = 180;
export const DUREE_PLAN_MIN = 4;
export const DUREE_PLAN_MAX = 12;

export function dureePlanValide(duree: number): number {
  return Math.min(DUREE_PLAN_MAX, Math.max(DUREE_PLAN_MIN, Math.round(duree)));
}

/** Seedance lite n'a pas de 4:5 : on demande du 3:4, rogné ensuite par le cadrage « cover » de la scène. */
export const RATIO_PLAN: Record<FormatMedia, string> = { "16:9": "16:9", "4:5": "3:4", "1:1": "1:1", "9:16": "9:16" };

/** Lyria 3 Clip (30 s fixes) pour un film de 30 s au plus, Lyria 3.5 (quelques minutes) au-delà. */
export function modeleMusique(dureeS: number): ModeleMusique {
  return dureeS <= prix.musique.modeles["lyria-3-clip-preview"].dureeMax ? "lyria-3-clip-preview" : "lyria-3.5";
}

const arrondi = (x: number) => Math.round(x * 1e6) / 1e6;

export function coutMusiqueUsd(modele: ModeleMusique): number {
  const m = prix.musique.modeles[modele];
  if (!m) throw new Error(`prix inconnu pour le modèle de musique « ${modele} »`);
  return m.parMorceau;
}

export function coutImagesUsd(n: number, modele: keyof typeof prix.images.modeles = MODELE_IMAGE): number {
  const m = prix.images.modeles[modele];
  if (!m) throw new Error(`prix inconnu pour le modèle d'images « ${modele} »`);
  return arrondi(m.parImage1K * n);
}

export function coutPlanUsd(duree: number): number {
  return arrondi(prix.plans.modeles[MODELE_PLAN].parSeconde[RESOLUTION_PLAN] * dureePlanValide(duree));
}

// Crédits (grille PROVISOIRE de service/src/config.ts, GRILLE_CREDITS ; fixée après la bêta).
export const CREDITS_MEDIAS = { musiqueGeneree: 1, troisImages: 1, planVideo5s: 2 } as const;
export const creditsMusique = () => CREDITS_MEDIAS.musiqueGeneree;
export const creditsImages = (n: number) => Math.max(1, Math.ceil(n / 3)) * CREDITS_MEDIAS.troisImages;
export const creditsPlan = (duree: number) => Math.max(1, Math.ceil(dureePlanValide(duree) / 5)) * CREDITS_MEDIAS.planVideo5s;
// Durée d'un plan généré pour une scène de `duree` secondes (4 à 8 s, bornée par le fournisseur).
export const dureePlanDeScene = (duree: number | undefined) => dureePlanValide(Math.min(8, Math.max(4, Math.round(duree ?? 5))));
/** Crédits du service pour les candidats d'une scène (studio web : prix annoncé avant la génération). */
export function creditsGeneration(type: "image" | "plan", dureeScene: number | undefined, n = 3): number {
  return type === "image" ? creditsImages(n) : creditsPlan(dureePlanDeScene(dureeScene)) * n;
}

type Refus = { ok: false; erreur: string };
const refus = (erreur: string): Refus => ({ ok: false, erreur });

function lirePrompt(v: unknown): string | Refus {
  const p = typeof v === "string" ? v.trim() : "";
  if (!p) return refus("prompt manquant");
  if (p.length > PROMPT_MEDIA_MAX) return refus(`prompt de ${p.length} caractères : ${PROMPT_MEDIA_MAX} au plus`);
  return p;
}
const lireFormat = (v: unknown): FormatMedia | null => (FORMATS_MEDIA as readonly string[]).includes(String(v)) ? (v as FormatMedia) : null;

export function validerMusique(c: { prompt?: unknown; duree?: unknown }): Refus | { ok: true; prompt: string; duree: number; modele: ModeleMusique } {
  const prompt = lirePrompt(c.prompt);
  if (typeof prompt !== "string") return prompt;
  if (typeof c.duree !== "number" || !Number.isFinite(c.duree) || c.duree < DUREE_MUSIQUE_MIN || c.duree > DUREE_MUSIQUE_MAX) {
    return refus(`durée de musique entre ${DUREE_MUSIQUE_MIN} et ${DUREE_MUSIQUE_MAX} s`);
  }
  return { ok: true, prompt, duree: c.duree, modele: modeleMusique(c.duree) };
}

export function validerImages(c: { prompt?: unknown; format?: unknown; n?: unknown }): Refus | { ok: true; prompt: string; format: FormatMedia; n: number } {
  const prompt = lirePrompt(c.prompt);
  if (typeof prompt !== "string") return prompt;
  const format = lireFormat(c.format);
  if (!format) return refus(`format inconnu (${FORMATS_MEDIA.join(", ")})`);
  const n = c.n === undefined ? IMAGES_PAR_APPEL_MAX : c.n;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > IMAGES_PAR_APPEL_MAX) return refus(`1 à ${IMAGES_PAR_APPEL_MAX} images par appel`);
  return { ok: true, prompt, format, n };
}

export function validerPlan(c: { prompt?: unknown; format?: unknown; duree?: unknown }): Refus | { ok: true; prompt: string; format: FormatMedia; duree: number } {
  const prompt = lirePrompt(c.prompt);
  if (typeof prompt !== "string") return prompt;
  const format = lireFormat(c.format);
  if (!format) return refus(`format inconnu (${FORMATS_MEDIA.join(", ")})`);
  if (typeof c.duree !== "number" || !Number.isFinite(c.duree)) return refus("durée du plan manquante");
  return { ok: true, prompt, format, duree: dureePlanValide(c.duree) };
}

// Corps des requêtes Interactions (https://ai.google.dev/gemini-api/docs/music-generation et image-generation).
export const corpsMusique = (modele: ModeleMusique, prompt: string) => ({ model: modele, input: prompt });
export const corpsImage = (prompt: string, format: FormatMedia) => ({
  model: MODELE_IMAGE, input: prompt,
  response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: format, image_size: "1K" },
});
export const corpsPlan = (prompt: string, format: FormatMedia, duree: number) => ({
  input: { prompt, duration: dureePlanValide(duree), resolution: RESOLUTION_PLAN, aspect_ratio: RATIO_PLAN[format] },
});

type Bloc = { type?: string; text?: string; data?: string; mime_type?: string };
export type Interaction = { texte: string; audio?: { data: string; mime: string }; images: { data: string; mime: string }[] };

/** Réponse d'Interactions : blocs des étapes « model_output » (texte des sections, audio, images en base64). */
export function lireInteraction(rep: unknown): Interaction {
  const steps = ((rep as { steps?: { type?: string; content?: Bloc[] }[] } | null)?.steps ?? []).filter((s) => s?.type === "model_output");
  const blocs = steps.flatMap((s) => s.content ?? []);
  const texte = blocs.filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
  const audios = blocs.filter((b) => b.type === "audio" && b.data);
  const images = blocs.filter((b) => b.type === "image" && b.data).map((b) => ({ data: b.data!, mime: b.mime_type ?? "image/jpeg" }));
  const a = audios.at(-1);
  return { texte, images, ...(a ? { audio: { data: a.data!, mime: a.mime_type ?? "audio/mpeg" } } : {}) };
}

export type EtatPrediction = { etat: "en_cours"; id: string } | { etat: "fait"; id: string; url: string } | { etat: "echec"; id: string; erreur: string };

/** Prédiction Replicate : starting/processing en cours ; succeeded avec une URL de sortie ; le reste en échec. */
export function etatPrediction(rep: unknown): EtatPrediction {
  const r = (rep ?? {}) as { id?: string; status?: string; output?: unknown; error?: unknown };
  const id = String(r.id ?? "");
  if (r.status === "starting" || r.status === "processing") return { etat: "en_cours", id };
  if (r.status === "succeeded") {
    const o = r.output;
    const url = typeof o === "string" ? o : Array.isArray(o) ? o.find((x) => typeof x === "string") : undefined;
    return url ? { etat: "fait", id, url } : { etat: "echec", id, erreur: "Replicate n'a rendu aucune vidéo" };
  }
  return { etat: "echec", id, erreur: typeof r.error === "string" && r.error ? r.error : `prédiction ${r.status ?? "illisible"}` };
}
