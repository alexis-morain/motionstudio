// Images et plans générés, partie pure (lot 0.5) : prompt depuis l'intention et la charte, choix d'un candidat dans le
// storyboard. Partagée par le moteur (generer.ts) et le studio web (medias-projet.ts).
import type { FormatMedia } from "../fournisseurs/medias-commun";
import type { Film } from "../film/schema";

export type CharteMedia = {
  /** Couleurs de la marque, en hexadécimal (accent d'abord). */
  couleurs?: string[];
  /** Ton de la marque : « chaleureux artisanal », « sobre et technique »… */
  ton?: string;
  /** Style d'image voulu ; sinon déduit du ton. */
  style?: "photo" | "illustration";
};
export type DemandeCandidats = { intention: string; charte?: CharteMedia; format?: FormatMedia; n?: number; duree?: number };

const ORIENTATION: Record<FormatMedia, string> = {
  "16:9": "wide landscape composition",
  "4:5": "portrait composition, slightly taller than wide",
  "1:1": "square composition",
  "9:16": "tall vertical composition for a phone screen",
};

/** Illustration si le ton parle de tech, de logiciel ou d'abstrait ; photo réaliste sinon. */
export function styleDepuisTon(ton = ""): "photo" | "illustration" {
  return /tech|logiciel|saas|abstrait|flat|illustr|numérique|numerique|software|startup/i.test(ton) ? "illustration" : "photo";
}

export function promptMedia(o: { intention: string; charte?: CharteMedia; format: FormatMedia; type?: "image" | "plan" }): string {
  const c = o.charte ?? {};
  const style = c.style ?? styleDepuisTon(c.ton);
  const rendu =
    o.type === "plan"
      ? "Short cinematic shot, slow steady camera movement, natural motion, realistic lighting."
      : style === "photo"
        ? "Realistic photograph, natural light, shallow depth of field, clean uncluttered composition."
        : "Clean flat editorial illustration, simple shapes, generous empty space.";
  const couleurs = c.couleurs?.length ? `Color palette inspired by ${c.couleurs.slice(0, 3).join(", ")}, restrained.` : "";
  const ton = c.ton ? `Mood: ${c.ton}.` : "";
  return [
    o.intention.trim().replace(/\.$/, "") + ".",
    rendu,
    couleurs,
    ton,
    `${ORIENTATION[o.format]}.`,
    "No text, no letters, no logos, no watermark, no people's faces in close-up.",
  ].filter(Boolean).join(" ");
}

type SceneBrute = { type: string; [cle: string]: unknown };

/** Pure : renvoie un storyboard dont la scène `index` pointe sur le candidat (image → `image`, vidéo → `fichier`). */
export function appliquerCandidat<T extends { scenes: SceneBrute[] }>(storyboard: T, index: number, chemin: string): T {
  const s = storyboard.scenes[index];
  if (!s) throw new Error(`scène ${index} introuvable`);
  if (s.type !== "image" && s.type !== "video") throw new Error(`la scène ${index} (« ${s.type} ») n'a ni image ni vidéo à remplacer`);
  const champ = s.type === "image" ? "image" : "fichier";
  return { ...storyboard, scenes: storyboard.scenes.map((x, i) => (i === index ? { ...x, [champ]: chemin } : x)) };
}


export type Generes = Record<string, { type: "image" | "plan"; fichiers: string[]; prompt: string; date: string }>;

// Intention par défaut d'une scène image ou vidéo : son titre et sa légende.
export function intentionDe(f: Film, index: number): string {
  const s = f.scenes[index];
  if (s?.type === "image") return [s.titre, s.legende].filter(Boolean).join(". ");
  if (s?.type === "video") return s.titre;
  throw new Error(`la scène ${index + 1} n'est ni une image ni une vidéo`);
}

export function charteDe(f: Film, ton?: string): CharteMedia {
  return { couleurs: [f.da.accent, ...(f.da.palette ?? []).filter((c) => c !== f.da.accent), f.da.fond].slice(0, 5), ton };
}

