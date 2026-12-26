// Structure d'un film gardée comme modèle (lot C3) : ordre des scènes, durées, transitions, fonds, réglages. Jamais les
// textes, les images ni l'intention d'une scène libre : un modèle tiré du film d'un client ne doit rien dire de lui.
// Pur : le prompt du storyboard l'importe, sur la machine, dans le navigateur et dans le service.
import { z } from "zod";
import { DUREE_LIMITES } from "./modeles";
import { dureeFilmImages, FPS, scene, type Film, type Scene } from "./film/schema";
import { TRANSITIONS } from "./reference/fiche";

const TYPES = scene.options.map((o) => (o.shape.type as z.ZodLiteral<Scene["type"]>).value) as [Scene["type"], ...Scene["type"][]];
const sceneModele = z.object({
  type: z.enum(TYPES), duree: z.number().min(0.5).max(60), transition: z.enum(TRANSITIONS).optional(),
  fond: z.enum(["normal", "fort"]).optional(), elements: z.number().int().min(1).max(12).optional(),
});
const structure = z.object({
  secondes: z.number().min(1).max(600), scenes: z.array(sceneModele).min(1).max(24),
  bruitages: z.boolean().optional(), sousTitres: z.boolean().optional(), tempsForts: z.boolean().optional(),
});
export type Structure = z.infer<typeof structure>;

/** Structure relue d'un projet, d'un fichier ou d'un envoi : null si elle manque ou ne tient pas dans ce schéma. */
export const lireStructure = (brut: unknown): Structure | null => structure.safeParse(brut).data ?? null;

const LISTES = ["lignes", "etiquettes", "cartes", "points", "etapes", "series"] as const;
export function structureDuFilm(f: Film): Structure {
  return structure.parse({
    secondes: Math.round(dureeFilmImages(f) / FPS),
    ...(f.bruitages ? { bruitages: true } : {}), ...(f.sousTitres ? { sousTitres: true } : {}), ...(f.tempsForts === false ? { tempsForts: false } : {}),
    scenes: f.scenes.map((s) => {
      const x = s as Record<string, unknown>;
      const elements = LISTES.map((k) => x[k]).find((v): v is unknown[] => Array.isArray(v) && v.length > 0)?.length;
      return { type: s.type, duree: Math.round(s.duree * 10) / 10, ...(s.transition ? { transition: s.transition } : {}), ...(x.fond ? { fond: x.fond } : {}), ...(elements ? { elements } : {}) };
    }),
  });
}

/** Durée demandée par un modèle personnel laissé sur « auto », dans les bornes admises. */
export const dureeDeStructure = (s: Structure) => Math.min(DUREE_LIMITES[1], Math.max(DUREE_LIMITES[0], Math.round(s.secondes)));

/** Réglages du film repris du modèle, à poser sur le storyboard écrit. */
export function reglagesStructure(projet: Record<string, unknown>): Pick<Partial<Film>, "bruitages" | "sousTitres" | "tempsForts"> {
  const s = lireStructure(projet.structure);
  if (!s) return {};
  const { bruitages, sousTitres, tempsForts } = s;
  return Object.fromEntries(Object.entries({ bruitages, sousTitres, tempsForts }).filter(([, v]) => v !== undefined));
}

/** Consigne du storyboard ; `visee` : durée demandée, quand elle diffère de celle du film d'origine. */
export function consigneStructure(s: Structure | null, visee?: number): string {
  if (!s) return "";
  const k = visee ? visee / s.secondes : 1;
  const n = (x: number) => String(Math.round(x * 10) / 10);
  const lignes = s.scenes.map((x, i) => [`${i + 1}. "${x.type}"`, `${n(x.duree * k)} s`, x.elements ? `${x.elements} élément${x.elements > 1 ? "s" : ""}` : "",
    x.transition ? `transition "${x.transition}"` : "", x.fond ? `fond "${x.fond}"` : ""].filter(Boolean).join(", "));
  return `Modèle de l'utilisateur, tiré d'un de ses films. Reprends cette suite de ${s.scenes.length} scènes, dans cet ordre, avec ces durées à 20 % près ; elle l'emporte sur les conseils de rythme et de variété plus haut :
${lignes.join("\n")}
Le contenu vient seulement du site et du brief de ce projet. Quand la matière d'une scène manque (capture, photo, vidéo, citation, chiffre sourcé), remplace-la par une "accroche", des "points" ou des "etapes" de même durée.`;
}
