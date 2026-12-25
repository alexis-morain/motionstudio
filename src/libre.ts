// Projet libre : licence, code source et mention de Remotion. Un seul endroit : l'adresse du dépôt se change ici.
export const DEPOT_SOURCE = "https://github.com/alexis-morain/motionstudio";
export const LICENCE = "AGPL-3.0-or-later";
export const LICENCE_REMOTION = "https://www.remotion.dev/license";
/** Dons : page GitHub Sponsors de l'auteur (don ponctuel ou mensuel, au choix de chacun). */
export const COMPTE_SPONSORS = "alexis-morain";
export const SOUTENIR = `https://github.com/sponsors/${COMPTE_SPONSORS}`;
/** Mêmes liens et même ordre que les autres projets de l'auteur (Booklibre, Permis côtier) : GitHub Sponsors d'abord. */
export const DONS = [
  { nom: "GitHub Sponsors", lien: SOUTENIR },
  { nom: "Ko-fi", lien: "https://ko-fi.com/alexismorain" },
  { nom: "Buy Me a Coffee", lien: "https://buymeacoffee.com/alexismorain" },
  { nom: "PayPal", lien: "https://paypal.me/alexmorain2612" },
];
/** Lien du studio vers la fenêtre de réglages de l'app de bureau (le studio n'a aucun pont vers le processus principal). */
export const LIEN_REGLAGES_APP = "motionstudio://reglages";
/** Panneaux de cette fenêtre qu'un lien peut viser (liste fermée, relue par app/securite.ts). */
export const PANNEAUX_REGLAGES_APP = ["modele", "elevenlabs", "films", "whisper", "service"] as const;
export type PanneauReglagesApp = (typeof PANNEAUX_REGLAGES_APP)[number];
export const lienReglagesApp = (panneau: PanneauReglagesApp) => `${LIEN_REGLAGES_APP}/${panneau}`;

/** Studio web sans service : pas d'étude d'adresse. Traduit par src/i18n/moteur.ts. */
export const SANS_SERVICE_ETUDE = "L'étude d'une adresse de site se fait dans l'app de bureau MotionStudio (ou avec un service hébergé par toi, dans Réglages › Service). Ici, pars d'un brief.";
