// Textes de la prise en main (23/12) : accueil sans film, guide du premier film, aide contextuelle, page « Comment ça
// marche ». À part de fr.ts pour ne pas croiser les autres chantiers ; aide-en.ts a exactement la même forme.
// On parle de « ton modèle d'IA », jamais de Claude seul : le studio en accepte d'autres.
import type { IdEtape } from "../visite-etapes";

export const aideFr = {
  bienvenue: {
    titre: "Un site ou une idée devient un film de lancement",
    texte: "Donne l’adresse d’un site, ou décris ton film en une phrase. Ton modèle d’IA écrit le storyboard, le studio vérifie les chiffres et la mise en page, puis rend un MP4 en 16:9, 4:5, 1:1 ou 9:16. Tout se passe sur ta machine, sans compte. Gratuit, sans filigrane ni crédits.",
    texteWeb: "Décris ton film en une phrase. Ton modèle d’IA écrit le storyboard, le studio vérifie les chiffres et la mise en page, puis rend un MP4 en 16:9, 4:5, 1:1 ou 9:16, dans ce navigateur, sans compte. Gratuit, sans filigrane ni crédits.",
    cheminAria: "Comment un film se fait",
    chemin: [
      { titre: "L’étude du site", texte: "Couleurs, police, logo, captures et chiffres repris de la page." },
      { titre: "Le storyboard", texte: "Écrit par ton modèle, puis contrôlé : chiffres sourcés, textes qui tiennent dans le cadre." },
      { titre: "Le rendu", texte: "Un MP4 avec voix off et sous-titres si tu veux, prêt à publier." },
    ],
    cheminWeb: [
      { titre: "Ton brief", texte: "L’idée, le public, l’appel à l’action, et tes images si tu en as." },
      { titre: "Le storyboard", texte: "Écrit par ton modèle, puis contrôlé : chiffres repris du brief, textes qui tiennent dans le cadre." },
      { titre: "Le rendu", texte: "Un MP4 calculé dans ce navigateur, voix et sous-titres compris." },
    ],
    duree: "Compte une à trois minutes pour un film de 25 secondes, selon ton modèle et ta machine.",
    modelePret: "Ton modèle d’IA est branché.",
    modeleAbsent: "Il faut d’abord brancher un modèle d’IA : c’est lui qui écrit le film.",
    brancher: "Brancher mon modèle",
    brancherWeb: "Saisir ma clé dans les réglages",
    commencer: "Faire mon premier film, guidé",
    exemples: "Voir des films d’exemple",
    commentCaMarche: "Comment ça marche",
  },
  visite: {
    aria: "Guide du premier film",
    etape: (n: number, total: number) => `Étape ${n} sur ${total}`,
    suivant: "Suivant", precedent: "Précédent", terminer: "Terminer", fermer: "Fermer le guide",
    fermerAide: "Échap ferme le guide. Il se relance depuis « Comment ça marche ».",
    reprendre: (n: number, total: number) => `Reprendre le guide (${n} sur ${total})`,
    etapes: {
      depart: { titre: "Le point de départ", texte: "Un site : le studio en reprend les couleurs, le logo, les captures et les chiffres. Un brief : tu décris le film et tu ajoutes tes images ensuite." },
      modele: { titre: "Le modèle de film", texte: "Lancement, explainer, post social… Chaque modèle propose une durée, un format et une voix off. Tout reste modifiable." },
      duree: { titre: "Durée et format", texte: "Choisis une durée ou laisse « Auto ». Le format se change plus tard, dans l’éditeur, sans rien réécrire." },
      creer: { titre: "Lancer le film", texte: "Clique sur le bouton : le projet se crée et l’éditeur s’ouvre." },
      preparation: { titre: "Le storyboard s’écrit", texte: "Ton modèle d’IA écrit les scènes, le studio les contrôle. Compte une minute environ ; tu peux rester sur cette page." },
      preparationBrief: { titre: "Écrire le storyboard", texte: "Ajoute tes images si tu en as (elles deviennent des scènes), puis lance l’écriture : ton modèle d’IA écrit les scènes, le studio les contrôle." },
      scenes: { titre: "Les scènes", texte: "Chaque bloc est une scène. Clique sur l’une d’elles : l’aperçu s’y place et ses textes s’ouvrent à droite, modifiables directement." },
      demande: { titre: "Modifier en le demandant", texte: "Écris ce que tu veux changer, par exemple « titre plus court ». Ton modèle réécrit la scène, le studio la contrôle, et « Annuler » revient en arrière." },
      exporter: { titre: "Exporter", texte: "Quand l’aperçu te plaît, ouvre l’export." },
      rendre: { titre: "Rendre le MP4", texte: "Choisis une musique si tu veux, puis rends le film. Le calcul prend environ une seconde par seconde de film." },
      telecharger: { titre: "Ton film est prêt", texte: "Télécharge le MP4. Pour un autre format, change-le en haut et rends à nouveau : les scènes s’adaptent." },
    } as Record<IdEtape | "preparationBrief", { titre: string; texte: string }>,
  },
  contexte: {
    ouvrir: (sujet: string) => `Aide : ${sujet}`,
    libre: { sujet: "scène libre", texte: "Une scène libre n’a pas de gabarit : ton modèle d’IA écrit le code de l’animation d’après l’intention. Le studio la compile, l’essaie dans le format du film et la relit avant de la garder. Décris ce qu’on doit voir et donne les textes exacts." },
    timeline: { sujet: "timeline", texte: "Chaque bloc est une scène, sa largeur est sa durée. Clique pour la choisir, tire son bord droit pour l’allonger ou la raccourcir. Les pistes du dessous montrent les transitions, la voix, les sous-titres, les bruitages et la musique." },
    style: { sujet: "couleurs et marque", texte: "Couleurs, logo et police viennent du site étudié ou du kit de marque. Ici, tu les changes pour ce film seulement. Une marque (barre latérale, « Marques ») garde la charte, le logo et des faits validés pour les films suivants." },
    duree: {
      sujet: "durée du film",
      plus: (d: string, raison: "lecture" | "voix" | "scenes") => `Tu as demandé ${d} s. Le film dure plus : ${raison === "voix" ? "chaque scène dure au moins le temps de sa voix off" : "les scènes s’allongent pour laisser lire chaque texte"}. Raccourcis des textes ou retire une scène pour revenir à la durée voulue.`,
      moins: (d: string, raison: "lecture" | "voix" | "scenes") => `Tu as demandé ${d} s. Le film dure moins : ${raison === "voix" ? "la voix off est plus courte que prévu" : "des scènes ont été raccourcies ou retirées"}. Allonge une scène dans la timeline, ou ajoute-en une.`,
      demandee: (d: string) => `demandé : ${d} s`,
    },
  },
  tuto: {
    compte: (n: number, total: number) => `${n} sur ${total}`,
    suivant: "Suivant", precedent: "Précédent", passer: "Passer", fermer: "Fermer", commencer: "Faire mon premier film", ouvrir: "Voir le tuto",
    etapes: [
      { titre: "Pars d’un site ou d’une idée", texte: "Colle une adresse : le studio en reprend les couleurs, le logo, les captures et les chiffres. Sans site, une phrase suffit." },
      { titre: "Ton modèle d’IA écrit les scènes", texte: "En une minute environ, tu as un storyboard à lire comme une bande : un bloc par scène, large comme sa durée." },
      { titre: "Retouche ce que tu veux", texte: "Clique sur une scène pour changer son texte, ou demande la modification en une phrase. Tu peux toujours annuler." },
      { titre: "Sors ton MP4", texte: "Choisis le format, une musique si tu veux, puis rends le film. Les scènes s’adaptent à chaque format." },
    ],
    etapesWeb: [
      { titre: "Pars d’une idée", texte: "Décris le film en une phrase et ajoute tes images si tu en as. L’étude d’un site se fait dans l’app de bureau." },
      { titre: "Ton modèle d’IA écrit les scènes", texte: "En une minute environ, tu as un storyboard à lire comme une bande : un bloc par scène, large comme sa durée." },
      { titre: "Retouche ce que tu veux", texte: "Clique sur une scène pour changer son texte, ou demande la modification en une phrase. Tu peux toujours annuler." },
      { titre: "Sors ton MP4", texte: "Choisis le format, une musique si tu veux, puis rends le film dans ce navigateur. Les scènes s’adaptent à chaque format." },
    ],
    dessin: { brief: "Portes ouvertes de l’atelier, le 14 mars", scenes: ["Accroche", "Produit", "Chiffres", "Fin"], avant: "Découvrez notre nouvelle gamme d’escaliers", demande: "titre plus court", apres: "Vos escaliers, sur mesure" },
  },
  credits: {
    titre: "Crédits", lien: "Crédits et soutien",
    intro: "MotionStudio est libre et gratuit. Voici qui le fait, qui le soutient et ce dont il se sert.",
    soutenirTitre: "Soutenir le projet", soutenirTexte: "Un don aide à payer le temps passé sur le projet. Il n’ouvre aucune fonction : tout est déjà là, pour tout le monde.",
    soutenir: "Faire un don", soutenirAide: "GitHub Sponsors : par mois ou une seule fois, 0 % de frais. Soutien volontaire, sans contrepartie. Pas de reçu fiscal.",
    sponsors: "Sponsors", aucunSponsor: "Personne pour l’instant. Les sponsors publics sont cités ici, à chaque nouvelle version.",
    auteur: "Auteur", auteurTexte: ", qui conçoit et développe MotionStudio.",
    code: "Code", codeTexte: (l: string) => `Logiciel libre, sous licence ${l}.`, voirCode: "Voir le code source",
    briques: "Construit avec", briquesAide: "Remotion et le Claude Agent SDK ne sont pas des logiciels libres.", voirLicences: "Toutes les licences",
    roles: { rendu: "rendu des films", video: "lecture et écriture vidéo", etude: "étude des sites", pdf: "lecture des PDF", voix: "voix gratuites", phonetique: "phonétique des voix", inference: "calcul des voix dans la page", interface: "interface", controle: "contrôle des storyboards", bureau: "app de bureau", claude: "connexion à un abonnement Claude", police: "police de l’interface" },
    musiquesVoix: "Musiques et voix",
    marques: "Claude est une marque d’Anthropic, ChatGPT une marque d’OpenAI. MotionStudio est un projet indépendant, sans lien avec Anthropic, OpenAI ni Remotion.",
  },
  page: {
    tuto: "Voir le tuto",
    titre: "Comment ça marche",
    intro: "MotionStudio fait des films courts de lancement ou d’explication, à partir d’un site ou d’un brief. Ton modèle d’IA écrit, le studio contrôle et rend. Pas de compte, pas de filigrane.",
    sections: [
      { titre: "Ce qu’il te faut", texte: "Un modèle d’IA branché : un abonnement Claude, une clé API ou un autre fournisseur selon ta version. Il écrit le storyboard, les scènes libres et les modifications demandées. Le rendu, les voix gratuites et les sous-titres n’en ont pas besoin." },
      { titre: "Du site au storyboard", texte: "Avec une adresse, le studio ouvre la page, en relève les couleurs, la police, le logo, des captures et les chiffres. Ton modèle écrit les scènes à partir de ces relevés. Le studio refuse un chiffre qui n’est pas sur le site ou dans le brief, et un texte qui sort du cadre." },
      { titre: "Retoucher", texte: "Clique sur une scène pour modifier ses textes à droite, ou demande la modification en une phrase. La timeline règle les durées ; l’onglet Style, les couleurs et le logo ; l’onglet Audio, la voix off, les sous-titres et les bruitages." },
      { titre: "Exporter", texte: "Le rendu sort un MP4 en 720p, 1080p ou 4K, et les sous-titres en SRT et VTT. Le format (16:9, 4:5, 1:1, 9:16) se change en haut de l’éditeur : les scènes s’adaptent, sans rien réécrire." },
    ],
    relancer: "Refaire le guide du premier film",
    exemples: "Voir des films faits avec MotionStudio",
    lien: "Comment ça marche",
  },
};

export type TextesAide = typeof aideFr;
