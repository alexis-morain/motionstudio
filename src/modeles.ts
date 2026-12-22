// Modèles de films proposés à la création. Chacun oriente le storyboard (durée, format conseillé, structure).
export type Modele = { nom: string; description: string; duree: [number, number]; format: "16:9" | "4:5" | "1:1" | "9:16"; voix: boolean; consigne: string };

export const MODELES: Record<string, Modele> = {
  lancement: {
    nom: "Lancement de produit", description: "Le produit, ce qu’il change, où le trouver.", duree: [20, 30], format: "16:9", voix: false,
    consigne: "Film de lancement : une accroche sur le problème, le produit qui agit à l’écran (site, appareils), deux ou trois faits concrets, puis la fin avec l’adresse.",
  },
  explainer: {
    nom: "Explainer ou démo", description: "Montrer comment ça marche, étape par étape.", duree: [35, 60], format: "16:9", voix: true,
    consigne: "Explainer : un cas concret qui entre au début et ressort transformé à la fin. Privilégie les scènes qui montrent le produit (site, vidéo, appareils). La voix off porte l’explication, le texte à l’écran reste court.",
  },
  entreprise: {
    nom: "Présentation d’entreprise", description: "Une entreprise, un artisan : savoir-faire, preuves, contact.", duree: [25, 35], format: "16:9", voix: false,
    consigne: "Présentation d’entreprise ou d’artisan : le métier et la zone, des images réelles (scènes image), un avis client s’il existe (citation), un chiffre sourcé, puis le contact (téléphone ou adresse du site).",
  },
  social: {
    nom: "Post réseaux sociaux", description: "Court et vertical, pour LinkedIn, Instagram, TikTok.", duree: [12, 18], format: "9:16", voix: false,
    consigne: "Post social très court : 4 ou 5 scènes, une accroche forte dès la première seconde, une seule idée, une fin avec l’appel à l’action. Pas d’ouverture longue.",
  },
  temoignage: {
    nom: "Témoignage client", description: "Un avis client mis en avant.", duree: [15, 25], format: "4:5", voix: false,
    consigne: "Témoignage : le contexte en une accroche, la citation d’un client recopiée mot pour mot comme scène centrale, une preuve, puis la fin. Sans citation disponible, base-toi sur le brief.",
  },
  annonce: {
    nom: "Annonce ou événement", description: "Une date, un lieu, une inscription.", duree: [12, 20], format: "1:1", voix: false,
    consigne: "Annonce : ce qui se passe, quand et où (données du brief uniquement), une image si disponible, puis l’appel à l’action (s’inscrire, réserver).",
  },
};

// Durée du film (lot 2.2) : « auto » garde les bornes du modèle ; une durée choisie (15 s à 2 min) donne une
// fourchette de ±10 % que le storyboard doit tenir.
export type ChoixDuree = number | "auto";
export const DUREE_LIMITES = [15, 120] as const;

export function lireDuree(v: unknown): ChoixDuree {
  if (v === undefined || v === null || v === "" || v === "auto") return "auto";
  const n = Number(v);
  if (!Number.isFinite(n) || n < DUREE_LIMITES[0] || n > DUREE_LIMITES[1]) throw new Error(`durée « ${v} » : de 15 s à 2 min, ou auto`);
  return Math.round(n);
}

export function cibleDuree(modele: string, duree: ChoixDuree = "auto"): [number, number] {
  if (duree === "auto") return (MODELES[modele] ?? MODELES.lancement).duree;
  return [Math.round(duree * 0.9), Math.round(duree * 1.1)];
}

// Une scène dure 3,5 à 5 s : de quoi dire au modèle combien en prévoir.
export const scenesConseillees = ([min, max]: [number, number]): [number, number] =>
  [Math.max(3, Math.floor(min / 5)), Math.min(24, Math.ceil(max / 3.5))];

// Durée réelle (après la synthèse des voix) hors de la fourchette, à 10 % au-dessus ou 20 % en dessous : message
// en clair, sinon null. Le storyboard ne contrôle qu'une estimation ; c'est ici qu'on sait.
export function ecartDuree(reelle: number, [min, max]: [number, number]): string | null {
  const s = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
  if (reelle > max * 1.1 + 1e-9) return `film de ${s(reelle)} s, plus long que la durée visée (${min} à ${max} s) : raccourcir une voix ou une scène`;
  if (reelle < min * 0.8 - 1e-9) return `film de ${s(reelle)} s, plus court que la durée visée (${min} à ${max} s)`;
  return null;
}
