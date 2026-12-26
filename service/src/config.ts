// Réglages du service. Les crédits par route sont provisoires : la grille est fixée après la bêta (décision 9).
import type { Route } from "../../src/prompts";
import { FORFAITS_GRILLE } from "../../src/forfait/grille";

export type Env = {
  DB: D1Database;
  EMAIL?: { send(message: { from: { email: string; name: string }; to: string; subject: string; text: string; html?: string }): Promise<{ messageId: string }> }; // Cloudflare Email Sending (lot W9), hors local
  EXPEDITEUR_MAIL?: string; // adresse de l'expéditeur des mails de connexion (motionstudio@saasradar.fr)
  BETA_FERMEE?: string; // « oui » : seules les adresses de la table invites peuvent se connecter (lot W9)
  RELAIS_JETON?: string; // secret partagé avec le relais du studio web : x-ms-ip-client n'est cru qu'avec lui (src/ip-client.ts)
  ENV?: string; // « local » : mails simulés (table mails), clé Anthropic factice permise
  ANTHROPIC_API_KEY?: string; // secret de l'organisation dédiée (wrangler secret put), jamais dans un fichier
  ANTHROPIC_URL?: string; // local : le faux Anthropic (service/scripts/faux-anthropic.ts)
  PLAFOND_ORGANISATION_USD?: string; // plafond mensuel posé chez Anthropic (20 $ au départ, décision 4)
  PLAFOND_JOUR_COMPTE_USD?: string; // dépense Claude maximale d'un compte par jour
  URL_APP?: string; // adresse ouverte par le lien du mail
  BETA_ORIGINES?: string; // origines permises pour POST /v1/beta depuis la page publique, séparées par des virgules
  SAUVEGARDES?: R2Bucket; // sauvegarde des projets web (lot W3, plan 11.6)
  STUDIO_ORIGINES?: string; // origines du studio web permises sur /v1/projets (CORS), séparées par des virgules
  PLACE_MAX_COMPTE_MO?: string; // place de sauvegarde par compte, provisoire (à fixer avec la grille de prix)
  ELEVENLABS_API_KEY?: string; // secret (wrangler secret put), jamais dans un fichier (lot W6)
  ELEVENLABS_URL?: string; // local : le faux ElevenLabs (service/scripts/faux-elevenlabs.ts)
  PLAFOND_ELEVENLABS_USD?: string; // plafond mensuel des voix ElevenLabs pour tout le service (10 $ provisoires, lot W6)
  AI?: { run(modele: string, entree: unknown): Promise<unknown> }; // Workers AI : transcription de repli, MeloTTS (lot W6)
  FORFAIT_CLE_PRIVEE?: string; // clé privée Ed25519 (PKCS#8, base64url) qui signe les jetons de forfait : secret, `admin.ts cle-forfait`
  DOMAINES_JETABLES?: string; // domaines jetables sans crédits offerts, séparés par des virgules (option)
  CREDITS_OFFERTS?: string; // crédits offerts à l'ouverture d'un compte (10 par défaut, décision 10)
  PARTAGES?: R2Bucket; // films partagés et dossiers de travail envoyés (lot 1.5)
  URL_PARTAGE?: string; // adresse publique des pages de partage (https://…/p/<id>) ; sinon celle du service
  PLACE_PARTAGES_KO?: string; // place des partages par compte, en Ko, pour tous les forfaits (essais)
  // Lot 0.5 : fournisseurs directs des médias générés (service/src/medias.ts). Clés en secrets, jamais dans un fichier.
  GEMINI_API_KEY?: string; // musique Lyria et images (API Gemini, projet Cloud facturé : obligatoire pour des clients dans l'EEE)
  GEMINI_URL?: string; // local : le faux Gemini (service/scripts/faux-gemini.ts)
  REPLICATE_API_TOKEN?: string; // plans Seedance
  REPLICATE_URL?: string; // local : le faux Replicate (service/scripts/faux-replicate.ts)
  PLAFOND_GEMINI_USD?: string; // plafond mensuel Gemini (musique et images) pour tout le service (10 $ provisoires)
  PLAFOND_REPLICATE_USD?: string; // plafond mensuel Replicate (plans) pour tout le service (10 $ provisoires)
  MEDIAS?: R2Bucket; // résultats gardés 24 h pour le rejeu d'une génération (une ligne D1 ne tient pas 2 Mo)
  BROWSER?: Fetcher; // Cloudflare Browser Run : étude des sites (lot W5) ; sous wrangler dev, Chrome local
  // Lot 1.2 : Stripe. Secrets en `wrangler secret put`, jamais dans un fichier. Mode réel refusé sauf STRIPE_MODE_REEL = « oui ».
  STRIPE_SECRET_KEY?: string; // sk_test_… (ou rk_test_…) ; une clé de production est refusée sans STRIPE_MODE_REEL
  STRIPE_WEBHOOK_SECRET?: string; // whsec_… de l'endpoint /v1/stripe/webhook
  STRIPE_MODE_REEL?: string; // « oui » : permet une clé de production (relecture juridique du mode crédits faite : décision du 8/12)
  STRIPE_URL?: string; // local : le faux Stripe (service/scripts/faux-stripe.ts)
  STRIPE_PRIX_PERSO?: string; STRIPE_PRIX_SOLO?: string; STRIPE_PRIX_PRO?: string; STRIPE_PRIX_STUDIO?: string; STRIPE_PRIX_RECHARGE?: string; // price_… (stripe-produits.ts)
  STRIPE_PORTAIL_CONFIG?: string; // bpc_… : configuration du portail client (stripe-produits.ts), sinon celle par défaut du compte
  URL_RETOUR_PAIEMENT?: string; // adresse où Stripe ramène le client après paiement ou portail (page du studio ou site)
  STRIPE_TOLERANCE_S?: string; // tolérance de l'horodatage des webhooks, en secondes (300 par défaut)
  MODELES_VOIX?: R2Bucket; // modèles des voix gratuites Piper (lot 0.6), posés par service/scripts/poser-modeles-voix.ts, servis sans session
  ETUDES?: R2Bucket; // fichiers des études (captures, polices, logo, images), 24 h, copiés ensuite par le studio (lot W5)
  REFERENCE?: DurableObjectNamespace; // Cloudflare Containers : yt-dlp et ffmpeg (service/conteneur/), film de référence par lien (lot W8)
  REFERENCE_URL?: string; // local : un conteneur lancé à la main (docker run -p 18080:8080) ou service/scripts/faux-conteneur-reference.ts
};

// Forfaits (lots 1.1 et 1.3, plan section 7) : la grille vit dans src/forfait/grille.ts (une seule source, PROVISOIRE : revue
// après la bêta, décision 9). Les limites voyagent dans le jeton de forfait signé ; le moteur et le studio web les appliquent
// au rendu, le Worker les applique à ce qui passe par lui (durée du storyboard). `creditsMois` : crédits versés à chaque
// facture payée (lot 1.2, Stripe).
export const FORFAITS = FORFAITS_GRILLE;
export const forfaitConnu = (f: string) => Object.hasOwn(FORFAITS, f);
export const creditsOfferts = (env: Env) => nombre(env.CREDITS_OFFERTS, 10);
// Durée de validité d'un jeton de forfait : l'app le renouvelle à chaque lancement et chaque jour ; un forfait résilié
// ne vaut plus hors ligne au-delà.
export const DUREE_JETON_JOURS = 7;
// Appareils par compte (retour du checker, point 3), PROVISOIRE : au-delà, un nouvel appareil est refusé ; un appareil
// sans nouvelle depuis 30 jours ne compte plus.
export const APPAREILS_MAX = 3;
export const APPAREIL_OUBLI_JOURS = 30;
// Partages (lot 1.5, décision 14) : 90 jours pour un rendu partagé, 30 jours pour un dossier de travail envoyé.
export const DUREE_PARTAGE_JOURS = 90;
export const DUREE_DOSSIER_JOURS = 30;
export const PARTAGES_ACTIFS_MAX: Record<string, number> = { decouverte: 3 }; // provisoire ; les autres : PARTAGES_ACTIFS_DEFAUT
export const PARTAGES_ACTIFS_DEFAUT = 50;
// Place totale des envois d'un compte (rendus partagés et dossiers de travail), par forfait : dans la grille (lot 1.1,
// PROVISOIRE). PLACE_PARTAGES_KO la remplace pour tous (essais).
export const placePartages = (env: Env, forfait: string) =>
  env.PLACE_PARTAGES_KO ? nombre(env.PLACE_PARTAGES_KO, 0) * 1024 : (FORFAITS[forfait] ?? FORFAITS.decouverte).placePartagesMo * 1024 * 1024;
// Place des projets web sauvegardés, par forfait (lot 1.1, PROVISOIRE). PLACE_MAX_COMPTE_MO la remplace pour tous (essais).
export const placeSauvegarde = (env: Env, forfait: string) =>
  env.PLACE_MAX_COMPTE_MO ? nombre(env.PLACE_MAX_COMPTE_MO, 1000) * 1024 * 1024 : (FORFAITS[forfait] ?? FORFAITS.decouverte).placeSauvegardeMo * 1024 * 1024;

// Grille des crédits par action (plan section 7, PROVISOIRE). Les routes Claude existantes la suivent ; les médias
// (lot 0.5) aussi, par src/fournisseurs/medias-commun.ts (CREDITS_MEDIAS, même valeurs, testé). En mode « apporte ton
// Claude », les lignes Claude ne passent pas par le Worker : 0 crédit.
export const GRILLE_CREDITS = {
  storyboardJusqua30s: 3,
  tranche30sEnPlus: 1,
  sceneLibre: 5, // ordre de grandeur d'une scène (2 par essai d'écriture + 1 par relecture, ci-dessous)
  retouche: 1, // les 3 premières d'un film offertes (à brancher avec l'identifiant du film, lot 1.1)
  voixElevenLabs30s: 1,
  musiqueGeneree: 1,
  troisImages: 1,
  planVideo5s: 2,
  doublage: 3,
  renduCloud: 1,
  etudeSite: 1, // étude d'un site par Browser Run (lot W5) : environ 20 s de navigateur, 0,0005 $
  visiteSite: 1, // visite filmée par Browser Run (lot W5) : 15 à 35 s de navigateur
} as const;

/** Crédits d'un storyboard : 3 jusqu'à 30 s, 1 par tranche de 30 s en plus (borne haute de la durée visée). */
export const creditsStoryboard = (dureeMax: number) => GRILLE_CREDITS.storyboardJusqua30s + Math.max(0, Math.ceil((dureeMax - 30) / 30)) * GRILLE_CREDITS.tranche30sEnPlus;

export const CREDITS_PAR_ROUTE: Record<Route, number> = {
  storyboard: 3,
  retouche: 1,
  libre: 2, // par essai d'écriture
  relecture: 1,
  doublage: 3,
  charte: 1,
  directions: 1,
  fiche: 1,
  bibliotheque: 1,
  post: 1,
};

export const nombre = (v: string | undefined, defaut: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : defaut);
export const plafondOrganisation = (env: Env) => nombre(env.PLAFOND_ORGANISATION_USD, 20);
export const plafondJour = (env: Env) => nombre(env.PLAFOND_JOUR_COMPTE_USD, 2);
export const plafondElevenLabs = (env: Env) => nombre(env.PLAFOND_ELEVENLABS_USD, 10);
export const plafondGemini = (env: Env) => nombre(env.PLAFOND_GEMINI_USD, 10);
export const plafondReplicate = (env: Env) => nombre(env.PLAFOND_REPLICATE_USD, 10);
// Routes Workers AI sans crédit (lot W6, valeurs provisoires en attendant la grille) : appels par compte et par heure.
export const LIMITE_HEURE_TRANSCRIPTION = 60;
export const LIMITE_HEURE_MELOTTS = 60;
// Études et visites de site par compte et par heure, comptées ensemble (lot W5, provisoire) : ouvertures du navigateur.
export const LIMITE_HEURE_ETUDE = 20;
// Films de référence par lien (lot W8, provisoire) : téléchargements par compte et par heure, sans crédit (pas de ligne dans la grille).
export const LIMITE_HEURE_REFERENCE = 10;
export const DUREE_LIEN_MIN = 15;
export const DUREE_SESSION_JOURS = 30;
export const TAILLE_MAX_REQUETE = 20 * 1024 * 1024; // images de relecture comprises
// Une image jointe : 5 Mo au plus (limite de l'API Messages), soit environ 6,7 millions de caractères en base64.
export const IMAGE_MAX_MO = 5;
export const IMAGE_MAX_BASE64 = Math.ceil((IMAGE_MAX_MO * 1024 * 1024 * 4) / 3);
