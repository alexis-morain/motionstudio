import { z } from "zod";
import { NOMS_ICONES } from "../libre/noms-icones";

// Un film = une DA tirée du site + une suite de scènes de la bibliothèque.
// Les chemins de fichiers sont relatifs au dossier du film, servi comme public/ au rendu.

const couleur = z.string().regex(/^#[0-9a-fA-F]{6}$/, "couleur attendue en #rrggbb");
const ligne = (max: number) => z.string().trim().min(1).max(max);

export const police = z.object({
  famille: z.string().min(1),
  fichiers: z.array(z.object({ poids: z.string().regex(/^\d{3}( \d{3})?$/), chemin: z.string().min(1) })).min(1),
});

export const da = z.object({
  fond: couleur,
  texte: couleur,
  accent: couleur,
  police: police.nullable(),
  logo: z.string().min(1).nullable(),
  logoFond: couleur.nullable().default(null).describe("Pastille derrière un logo qui se confond avec le fond"),
  // Charte enrichie (lot 0.3), relevée sur le site ; absente, les gabarits gardent leurs valeurs d'avant (src/film/charte.ts).
  surface: couleur.optional().describe("Fond des cartes du site"),
  bordure: couleur.optional().describe("Bordure dominante des cartes"),
  texteSecondaire: couleur.optional().describe("Couleur des paragraphes"),
  rayon: z.object({ bouton: z.number().min(0).max(999).optional(), carte: z.number().min(0).max(60).optional() }).optional()
    .describe("Rayons médians en px du site (999 : bouton en pilule)"),
  ombre: z.enum(["aucune", "douce", "marquee"]).optional().describe("Ombre des cartes du site"),
  palette: z.array(couleur).min(1).max(6).optional().describe("Couleurs de série de la marque, l'accent d'abord"),
  sombre: z.object({ fond: couleur.optional(), texte: couleur.optional(), accent: couleur.optional() }).optional()
    .describe("Thème sombre déclaré par le site (.dark), pour les fonds de temps fort"),
});

const duree = (min: number, max: number) => z.number().min(min).max(max);

// Durée minimale de chaque type de scène : le schéma l'impose, l'ajustement des durées la respecte.
export const DUREE_MIN = {
  ouverture: 1.5, accroche: 1.5, site: 3, mobile: 3, sections: 3, video: 3, appareils: 3, image: 2, citation: 2.5, points: 3, chiffre: 2, fin: 2.5,
  libre: 2.5, graphique: 3, etapes: 3, facecam: 1.5,
} as const;

// Voix off d'une scène : le texte dit, puis le fichier synthétisé et sa durée (écrits par `ms voix`).
export const voixScene = z.object({
  texte: z.string().trim().min(1).max(400),
  fichier: z.string().min(1).optional(),
  duree: z.number().positive().optional(),
  // Temps de chaque mot (s, depuis le début de la voix), relevés par whisper et recalés sur le texte (lot 2.4).
  mots: z.array(z.object({ texte: z.string(), debut: z.number().min(0), fin: z.number().min(0) })).max(400).optional(),
}).optional();

// Transition d'entrée dans une scène (lot 0.4). Raccords : la scène sortante part en accélérant dans une direction,
// l'entrante arrive à la même vitesse et freine. Rideau d'accent et glissement restent. Absente : règle par paire.
export const TRANSITIONS = ["rideau", "glissement", "gauche", "droite", "haut", "bas", "zoom-avant", "zoom-arriere"] as const;
export type Transition = (typeof TRANSITIONS)[number];
const transitionScene = z.enum(TRANSITIONS).optional()
  .describe("Transition d'entrée depuis la scène précédente : zoom-avant pour entrer dans le produit, gauche/droite pour enchaîner, haut/bas entre deux idées, rideau vers la fin, glissement entre deux captures");

// Fond de temps fort (src/film/temps-fort.ts) : absent, choix automatique (accroche, fin, une scène texte au plus) ;
// « fort » le demande, « normal » le retire. Sans effet sur une scène de capture ou si aucun fond fort n'est lisible.
const fondScene = z.enum(["normal", "fort"]).optional()
  .describe("Fond de la scène : automatique si absent ; fort = fond d'accent, d'encre ou sombre de la charte ; normal = fond du site");

// Bruitages de la scène (lot 2.5) : auto (selon le gabarit), aucun, ou une liste de sons datés.
const sfxScene = z.union([z.literal("auto"), z.literal("aucun"),
  z.array(z.object({ t: z.number().min(0).max(20), nature: z.enum(["whoosh", "impact", "clic", "pop", "montee"]) })).max(12)]).optional()
  .describe("Bruitages : auto par défaut, aucun, ou [{t en secondes, nature}]");

export const sceneOuverture = z.object({ type: z.literal("ouverture"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene, duree: duree(DUREE_MIN.ouverture, 20), nom: ligne(40) });
export const sceneAccroche = z
  .object({
    type: z.literal("accroche"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene,
    duree: duree(DUREE_MIN.accroche, 20),
    lignes: z.array(ligne(80)).min(1).max(2),
    motCle: z.string().min(1).max(40).optional().describe("Mot ou groupe de mots des lignes à surligner"),
  })
  .refine((s) => !s.motCle || s.lignes.some((l) => l.includes(s.motCle!)), { message: "le mot-clé doit figurer dans une ligne" });
export const sceneSite = z.object({
  type: z.literal("site"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.site, 20),
  titre: ligne(70),
  capture: z.string().min(1),
  defilement: z.number().min(0).max(0.85),
  etiquettes: z.array(ligne(30)).max(3).default([]).describe("Étiquettes courtes posées sur la capture, faits du site"),
});
export const sceneMobile = z.object({
  type: z.literal("mobile"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.mobile, 20),
  titre: ligne(70),
  capture: z.string().min(1),
  etiquettes: z.array(ligne(30)).max(2).default([]),
});
export const sceneSections = z.object({
  type: z.literal("sections"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.sections, 20),
  titre: ligne(60),
  cartes: z.array(z.object({ image: z.string().min(1), legende: ligne(40) })).min(2).max(4),
});
export const sceneVideo = z.object({
  type: z.literal("video"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.video, 20),
  titre: ligne(70),
  fichier: z.string().min(1).describe("Enregistrement d'écran dans le dossier du film (videos/…)"),
  debut: z.number().min(0).default(0).describe("Seconde de l'enregistrement où commence l'extrait"),
  zoom: z.number().min(1).max(1.8).default(1.15).describe("Zoom final, atteint progressivement"),
  zoomAuto: z.boolean().default(true).describe("Zoom sur les clics de l'enregistrement, s'il en a (lot 4.1)"),
  clics: z.object({ largeur: z.number().positive(), hauteur: z.number().positive(), clics: z.array(z.object({ t: z.number(), x: z.number(), y: z.number() })).max(200) })
    .optional().describe("Posé par le rendu depuis videos/<nom>.clics.json, ne pas remplir"),
});
export const sceneAppareils = z.object({
  type: z.literal("appareils"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.appareils, 20),
  titre: ligne(70),
  desktop: z.string().min(1),
  mobile: z.string().min(1),
});
export const sceneImage = z.object({
  type: z.literal("image"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.image, 20),
  image: z.string().min(1).describe("Photo ou visuel du projet (images/…)"),
  titre: ligne(70),
  legende: z.string().max(90).default(""),
});
export const sceneCitation = z.object({
  type: z.literal("citation"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.citation, 20),
  texte: ligne(220),
  auteur: z.string().max(60),
});
export const scenePoints = z.object({
  type: z.literal("points"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.points, 20),
  points: z.array(z.object({ titre: ligne(40), detail: ligne(90) })).min(1).max(3),
});
export const sceneChiffre = z.object({ type: z.literal("chiffre"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene, duree: duree(DUREE_MIN.chiffre, 20), valeur: ligne(12), legende: ligne(60) });
export const sceneFin = z.object({
  type: z.literal("fin"), voix: voixScene, transition: transitionScene, fond: fondScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.fin, 20),
  marque: ligne(40),
  phrase: ligne(70),
  cta: ligne(60),
});

// Graphique (lot 1.6) : des chiffres exacts et sourcés, en barres, courbe, anneau (parts d'un tout) ou compteurs.
export const sceneGraphique = z.object({
  type: z.literal("graphique"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.graphique, 20),
  titre: ligne(60),
  forme: z.enum(["barres", "courbe", "anneau", "compteurs"]).describe("barres : comparer ; courbe : une évolution dans le temps ; anneau : parts d'un tout ; compteurs : 2 ou 3 chiffres clés"),
  series: z.array(z.object({ etiquette: ligne(24), valeur: z.number() })).min(2).max(6),
  unite: z.string().max(6).default("").describe("Unité affichée après chaque valeur : %, €, h…"),
}).refine((s) => s.forme !== "anneau" || s.series.every((x) => x.valeur > 0), { message: "un anneau ne montre que des valeurs positives" })
  .refine((s) => s.forme !== "compteurs" || s.series.length <= 3, { message: "3 compteurs au plus" });

// Étapes (lot 1.6) : 2 à 5 étapes d'un parcours, chacune avec une icône du kit.
export const sceneEtapes = z.object({
  type: z.literal("etapes"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.etapes, 20),
  titre: ligne(60),
  etapes: z.array(z.object({ titre: ligne(30), detail: z.string().trim().max(70).optional(), icone: z.enum(NOMS_ICONES) })).min(2).max(5),
});

// Face caméra (lot 5.7) : une prise montée sans ses silences (facecam/prise-montee.mp4), son son compris ; mots-clés
// animés et inserts d'écran posés sur les mots dits. La durée est celle de la prise montée.
const motTemps = z.object({ texte: z.string(), debut: z.number().min(0), fin: z.number().min(0) });
export const sceneFacecam = z.object({
  type: z.literal("facecam"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: z.number().min(DUREE_MIN.facecam).max(180),
  fichier: z.string().min(1).describe("Prise montée (facecam/prise-montee.mp4)"),
  mots: z.array(motTemps).max(3000).default([]).describe("Mots dits, temps dans la prise montée (sous-titres)"),
  reperes: z.array(z.object({ t: z.number().min(0), mot: z.string().min(1).max(40), type: z.enum(["mot-cle", "insert"]) })).max(60).default([]),
  insert: z.string().min(1).optional().describe("Capture ou image montrée en plein cadre aux repères « insert », la caméra en incrustation"),
});

// Scène libre (lot 1.3) : son code TSX, écrit par Claude avec le kit ms-kit, vit dans un fichier du film
// (`fichier`, par exemple libres/03-kanban.tsx) ; ses textes sont dans `props`. `code` n'est jamais écrit dans
// storyboard.json : le rendu et l'aperçu le lisent dans le fichier et le passent au film. `repli` : un gabarit
// complet, posé par le storyboard, qui remplace la scène si son code ne peut pas être écrit.
export const sceneLibre = z.object({
  type: z.literal("libre"), voix: voixScene, transition: transitionScene, sfx: sfxScene,
  duree: duree(DUREE_MIN.libre, 20),
  intention: z.string().trim().min(10).max(600).describe("Ce que la scène montre, concrètement, avec les textes à afficher tirés du site ou du brief"),
  fichier: z.string().regex(/^libres\/[a-z0-9-]+\.tsx$/).optional().describe("Écrit par le moteur, ne pas remplir"),
  props: z.record(z.string(), z.unknown()).default({}).describe("Écrit par le moteur, ne pas remplir"),
  code: z.string().optional().describe("Posé par le rendu, ne pas remplir"),
  repli: z.record(z.string(), z.unknown()).optional().describe("Scène gabarit complète qui remplace celle-ci si le code échoue"),
  bibliotheque: z.string().regex(/^[a-z0-9-]+$/).optional().describe("Entrée de la bibliothèque réemployée : remplir ses emplacements dans props, aucun code à écrire"),
});

export const scene = z.discriminatedUnion("type", [
  sceneOuverture, sceneAccroche, sceneSite, sceneMobile, sceneAppareils, sceneSections, sceneImage, sceneVideo, scenePoints,
  sceneChiffre, sceneCitation, sceneFin, sceneLibre, sceneGraphique, sceneEtapes, sceneFacecam,
]);

export const musique = z.object({
  chemin: z.string().min(1).describe("Fichier audio dans le dossier du film"),
  credit: z.string().min(1).describe("Crédit exigé par la licence"),
});

export const format = z.enum(["16:9", "4:5", "1:1", "9:16"]);
export type Format = z.infer<typeof format>;

export function dimensions(f: Format): { largeur: number; hauteur: number } {
  if (f === "4:5") return { largeur: 1080, hauteur: 1350 };
  if (f === "1:1") return { largeur: 1080, hauteur: 1080 };
  if (f === "9:16") return { largeur: 1080, hauteur: 1920 };
  return { largeur: 1920, hauteur: 1080 };
}

export const film = z
  .object({
    da,
    scenes: z.array(scene).min(1).max(24).describe("Jusqu’à 24 scènes pour un film de 2 min"),
    musique: musique.nullable().default(null),
    format: format.default("16:9").describe("Chaque format a sa propre mise en page, pas un recadrage"),
    maquettes: z.enum(["plat", "3d"]).default("plat").describe("Appareils à plat ou en perspective 3D"),
    voixOff: z.object({ moteur: z.enum(["mac", "elevenlabs", "gratuite"]).describe("mac : voix du Mac ; elevenlabs : voix payante, par un service branché ; gratuite : voix libre du studio web"), voix: z.string().min(1) }).nullable().default(null),
    sousTitres: z.boolean().default(false).describe("Sous-titres animés de la voix off, mot dit surligné"),
    bruitages: z.boolean().default(false).describe("Bruitages : whoosh aux transitions, pops, impacts, montée vers la fin"),
    tempsForts: z.boolean().optional().describe("Fonds de temps fort (accroche, fin) : actifs par défaut, false les retire pour tout le film"),
  })
  .refine((f) => f.scenes.at(-1)?.type === "fin", { message: "le film se termine par une scène de fin" });

export type Film = z.infer<typeof film>;
export type Scene = z.infer<typeof scene>;
export type DA = z.infer<typeof da>;

export const FPS = 30;
export const TRANSITION_IMAGES = 10;

export function dureeFilmImages(f: Film, fps = FPS): number {
  const total = f.scenes.reduce((s, sc) => s + Math.round(sc.duree * fps), 0);
  return total - Math.max(0, f.scenes.length - 1) * TRANSITION_IMAGES;
}
