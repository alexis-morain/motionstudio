// Langue des pages de l'app : `?langue=en`, posée par le processus principal (réglage du studio, sinon langue du système).
// Le français est écrit dans les pages ; l'anglais se cherche ici par le texte français. {x} : valeur insérée après.
const EN = {
  // Réglages : en-tête et modèle
  "Réglages de MotionStudio": "MotionStudio settings",
  "Réglages": "Settings",
  "Tes comptes, tes clés et tes dossiers. Aucun compte MotionStudio n'est nécessaire. Un changement relance le studio en une seconde. La voix par défaut, les prononciations et les plafonds de dépense se règlent dans le studio, page Réglages.":
    "Your accounts, keys and folders. No MotionStudio account is needed. A change restarts the studio in a second. The default voice, pronunciations and spending caps are set in the studio, on the Settings page.",
  "Modèle d'IA : qui écrit tes films": "AI model: who writes your films",
  "Abonnement Claude (Pro, Max) par Claude Code": "Claude subscription (Pro, Max) through Claude Code",
  "MotionStudio lance Claude Code sur cet ordinateur : l'usage est compté sur ton abonnement Claude, ou facturé à ton compte Console.":
    "MotionStudio runs Claude Code on this computer: usage counts towards your Claude subscription, or is billed to your Console account.",
  "Abonnement ChatGPT (Plus, Pro)": "ChatGPT subscription (Plus, Pro)",
  "Connexion officielle à ton compte ChatGPT : les demandes d'IA utilisent ton abonnement. Rien n'est facturé en plus par MotionStudio. Expérimental, non vérifié sur un vrai compte.":
    "Official sign-in to your ChatGPT account: AI requests use your subscription. MotionStudio charges nothing on top. Experimental, not yet verified on a real account.",
  "Clé API": "API key",
  "La clé de ton compte chez Anthropic, OpenAI, OpenRouter, Google, Mistral, Groq et d'autres, ou un modèle sur cet ordinateur (Ollama, LM Studio). Facturé par le fournisseur. La clé reste chiffrée ici et ne part qu'à lui.":
    "The key from your account at Anthropic, OpenAI, OpenRouter, Google, Mistral, Groq and others, or a model on this computer (Ollama, LM Studio). Billed by the provider. The key stays encrypted here and is only sent to them.",
  "Piloter depuis mon assistant (MCP)": "Drive it from my assistant (MCP)",
  "Ton Claude Code, Claude Desktop ou autre assistant compatible MCP pilote MotionStudio par ses outils.":
    "Your Claude Code, Claude Desktop or any other MCP-compatible assistant drives MotionStudio through its tools.",
  "Enregistrer le mode": "Save this choice",
  "Un travail est en cours dans le studio : il se termine avec les réglages d'avant. Le studio redémarre juste après, et tes nouveaux réglages s'appliquent.":
    "A job is running in the studio: it finishes with the previous settings. The studio restarts right after, and your new settings apply.",
  // ChatGPT
  "Abonnement ChatGPT": "ChatGPT subscription",
  "Tu utilises ton abonnement ChatGPT": "You're using your ChatGPT subscription",
  "Les demandes d'IA de MotionStudio utilisent ton abonnement ChatGPT. Tu peux suivre et limiter l'usage dans les réglages de ChatGPT.":
    "MotionStudio's AI requests use your ChatGPT subscription. You can track and limit usage in ChatGPT's settings.",
  "Compris": "Got it",
  "Pas connecté.": "Not signed in.",
  "Pas connecté. Le navigateur s'ouvre pour te connecter et accepter l'usage de ton abonnement.": "Not signed in. Your browser opens so you can sign in and allow the use of your subscription.",
  "Continuer avec ChatGPT": "Continue with ChatGPT",
  "Changer de compte ChatGPT": "Switch ChatGPT account",
  "Se déconnecter": "Sign out",
  "Abonnement ChatGPT utilisé.": "Using your ChatGPT subscription.",
  "Gérer l'usage": "Manage usage",
  "Les modèles proposés sont ceux de ton compte. Sans choix, le premier de la liste sert pour les deux.": "These are the models your account offers. If you don't choose, the first one is used for both.",
  "Le premier de la liste": "First in the list",
  "Connecté à ChatGPT.": "Signed in to ChatGPT.",
  "Connecté à ChatGPT : {e}.": "Signed in to ChatGPT: {e}.",
  "Liste des modèles indisponible : {e}": "Model list unavailable: {e}",
  "Le navigateur s'ouvre : connecte-toi à ChatGPT et accepte l'usage de ton abonnement…": "Your browser is opening: sign in to ChatGPT and allow the use of your subscription…",
  "Déconnecté de ChatGPT : session révoquée.": "Signed out of ChatGPT: session revoked.",
  "Déconnecté ici, mais la révocation n'a pas pu être confirmée : retire MotionStudio dans les réglages de ChatGPT.": "Signed out here, but the revocation could not be confirmed: remove MotionStudio in ChatGPT's settings.",
  "Abonnement ChatGPT (compris dans l'abonnement)": "ChatGPT subscription (included)",
  // Clé API
  "Fournisseur": "Provider",
  "Serveur compatible OpenAI": "OpenAI-compatible server",
  "{n} (sur cet ordinateur)": "{n} (on this computer)",
  "Adresse du serveur": "Server address",
  "Adresse du serveur (par défaut {a})": "Server address (default {a})",
  "Adresse du serveur (https://…/v1)": "Server address (https://…/v1)",
  "clé API": "API key",
  "Enregistrer": "Save",
  "Oublier la clé": "Forget the key",
  "Aucune clé enregistrée.": "No key saved.",
  "Aucune clé enregistrée. Conseil : crée une clé dédiée avec un plafond de dépense chez le fournisseur.": "No key saved. Tip: create a dedicated key with a spending limit at your provider.",
  "Une clé est enregistrée (chiffrée par le système).": "A key is saved (encrypted by the system).",
  "Le chiffrement du système est indisponible : la clé ne peut pas être gardée.": "System encryption is unavailable: the key can't be stored.",
  "Une clé est enregistrée mais n'est plus lisible depuis la mise à jour de l'app (le Trousseau ne la lui rend plus) : elle est à ressaisir.": "A key is saved but can no longer be read since the app was updated (the Keychain won't release it): please enter it again.",
  "Une clé est enregistrée mais n'est plus lisible depuis la mise à jour de l'app : elle est à ressaisir.": "A key is saved but can no longer be read since the app was updated: please enter it again.",
  "Modèle standard": "Standard model",
  "Modèle fort (scènes difficiles)": "Strong model (difficult scenes)",
  "obligatoire : nom exact du modèle": "required: exact model name",
  "facultatif (sinon le standard)": "optional (otherwise the standard one)",
  "Modèles proposés par défaut : {s} (standard), {f} (fort). Laisse vide pour les garder.": "Default models: {s} (standard), {f} (strong). Leave empty to keep them.",
  "Ce fournisseur n'a pas de modèle par défaut : écris le nom exact du modèle à utiliser.": "This provider has no default model: enter the exact name of the model to use.",
  "Tester la connexion": "Test the connection",
  "Test en cours…": "Testing…",
  "Ça marche : {f}, modèle {m}, réponse « {r} ». Coût du test : {c}.": "It works: {f}, model {m}, reply “{r}”. Test cost: {c}.",
  "compris dans l'abonnement": "included in your subscription",
  "inconnu (pas de prix pour ce modèle)": "unknown (no price for this model)",
  "Échec : {e}": "Failed: {e}",
  "Enregistrement…": "Saving…",
  "Mode enregistré.": "Choice saved.",
  "Clé enregistrée.": "Key saved.",
  "Clé oubliée.": "Key forgotten.",
  "clé invalide : une seule ligne, sans espace": "invalid key: a single line, no spaces",
  "clé Anthropic attendue (sk-ant-…)": "an Anthropic key is expected (sk-ant-…)",
  "chiffrement du système indisponible : la clé ne peut pas être gardée": "system encryption unavailable: the key can't be stored",
  // MCP
  "Brancher MotionStudio sur Claude Code": "Connect MotionStudio to Claude Code",
  "Dans un terminal, une fois :": "In a terminal, once:",
  "Puis demande à Claude : « fais un film de lancement pour monsite.fr avec MotionStudio ».": "Then ask Claude: “make a launch film for mysite.com with MotionStudio”.",
  // ElevenLabs
  "Voix ElevenLabs (facultatif)": "ElevenLabs voices (optional)",
  "Avec la clé de ton compte ElevenLabs, ses voix s'ajoutent à la liste des voix off. ElevenLabs te facture au caractère. La clé reste chiffrée ici et ne part qu'à ElevenLabs.":
    "With the key from your ElevenLabs account, its voices are added to the voiceover list. ElevenLabs bills you per character. The key stays encrypted here and is only sent to ElevenLabs.",
  "Clé API ElevenLabs": "ElevenLabs API key",
  "Tester la clé": "Test the key",
  "Retirer la clé": "Remove the key",
  "Créer une clé sur ElevenLabs": "Create a key on ElevenLabs",
  "Ça marche : {n} voix disponibles.": "It works: {n} voices available.",
  "aucune clé ElevenLabs enregistrée": "no ElevenLabs key saved",
  "ElevenLabs ne répond pas : vérifie ta connexion": "ElevenLabs isn't responding: check your connection",
  "ElevenLabs refuse cette clé : vérifie-la, et qu'elle a le droit de lire les voix et de créer de l'audio": "ElevenLabs rejects this key: check it, and that it is allowed to read voices and create audio",
  // Dossier des films
  "Dossier des films": "Films folder",
  "Où l'app range tes films et leurs rendus.": "Where the app keeps your films and their renders.",
  "Choisir un dossier…": "Choose a folder…",
  "Ouvrir": "Open",
  "Revenir au dossier de l'app": "Back to the app's folder",
  "Dossier changé.": "Folder changed.",
  "Le dossier choisi est introuvable (disque débranché ?) : {d}. En attendant, l'app utilise celui-ci.": "The chosen folder can't be found (drive unplugged?): {d}. In the meantime, the app uses this one.",
  "un travail est en cours : change de dossier quand il est fini": "a job is running: change the folder once it's done",
  "ce dossier n'existe pas": "this folder doesn't exist",
  "choisis un dossier séparé de l'ancien (ni dedans, ni au-dessus)": "choose a folder separate from the old one (not inside it, nor above it)",
  "l'app ne peut pas écrire dans ce dossier": "the app can't write to this folder",
  // Service
  "Service (facultatif)": "Service (optional)",
  "Facultatif : pour qui héberge son propre service (dossier service/ du code source). Il sert à la sauvegarde, au partage, à l'étude de site en ligne et aux images, plans et musiques générés. Aucun compte n'est nécessaire pour faire un film.":
    "Optional: for people hosting their own service (service/ folder in the source code). It provides backup, sharing, online website analysis, and generated images, clips and music. No account is needed to make a film.",
  "Adresse du service": "Service address",
  "https://… (laisser vide sans service)": "https://… (leave empty without a service)",
  "Enregistrer l'adresse": "Save the address",
  "Adresse enregistrée.": "Address saved.",
  "Adresse mail": "Email address",
  "toi@exemple.fr": "you@example.com",
  "Recevoir le lien": "Get the link",
  "Code du lien": "Code from the link",
  "collé depuis le mail": "pasted from the email",
  "Se connecter": "Sign in",
  "Connecté au service.": "Signed in to the service.",
  "Connecté : {e}.": "Signed in: {e}.",
  "Déconnecté.": "Signed out.",
  "Reçois un lien de connexion par mail, puis colle le code du lien ici.": "Get a sign-in link by email, then paste the code from the link here.",
  "Si le service connaît cette adresse, un lien part : regarde ta boîte mail.": "If the service knows this address, a link is on its way: check your inbox.",
  "La connexion au service n'est plus lisible depuis la mise à jour de l'app : reconnecte-toi par un nouveau lien.": "The service sign-in can no longer be read since the app was updated: sign in again with a new link.",
  "aucune adresse de service réglée": "no service address set",
  // Sous-titres
  "Sous-titres et face caméra": "Subtitles and talking head",
  "Le modèle de transcription (466 Mo) se télécharge une fois.": "The transcription model (466 MB) is downloaded once.",
  "Le modèle de transcription est installé.": "The transcription model is installed.",
  "Télécharger le modèle": "Download the model",
  "Modèle installé.": "Model installed.",
  "{n} % téléchargés": "{n}% downloaded",
  "téléchargement du modèle impossible : voir le journal de l'app": "the model couldn't be downloaded: see the app's log",
  "Ouvrir les journaux": "Open the logs",
  // Claude Code
  "Fonctionne avec Claude Code": "Works with Claude Code",
  "Recherche de Claude Code…": "Looking for Claude Code…",
  "Installer Claude Code": "Install Claude Code",
  "Se connecter (abonnement Claude)": "Sign in (Claude subscription)",
  "Se connecter (compte Console)": "Sign in (Console account)",
  "Annuler": "Cancel",
  "Claude Code est édité par Anthropic et suit": "Claude Code is made by Anthropic and follows",
  "ses conditions": "its own terms",
  ". MotionStudio le lance tel quel : il ne voit ni ne garde tes identifiants.": ". MotionStudio runs it as is: it never sees or stores your credentials.",
  "Claude Code n'est pas sur cet ordinateur. MotionStudio peut l'installer pour toi : environ 170 Mo à télécharger, 340 Mo sur le disque.": "Claude Code isn't on this computer. MotionStudio can install it for you: about 170 MB to download, 340 MB on disk.",
  "Claude Code est installé. Il reste à te connecter, dans ton navigateur, sur la page d'Anthropic.": "Claude Code is installed. Now sign in, in your browser, on Anthropic's page.",
  "Claude Code est installé. Son état de connexion n'a pas pu être lu : il sera essayé au premier film.": "Claude Code is installed. Its sign-in status couldn't be read: it will be tried on your first film.",
  "Claude Code est prêt : connecté.": "Claude Code is ready: signed in.",
  "Claude Code est prêt : connecté, abonnement {a}.": "Claude Code is ready: signed in, {a} subscription.",
  "Téléchargement de Claude Code…": "Downloading Claude Code…",
  "Ton navigateur s'ouvre : termine la connexion sur la page d'Anthropic, puis reviens ici.": "Your browser is opening: finish signing in on Anthropic's page, then come back here.",
  "Vérification et installation…": "Checking and installing…",
  "Claude Code : {n} % téléchargés": "Claude Code: {n}% downloaded",
  "connexion annulée": "sign-in cancelled",
  // Premier lancement
  "Bienvenue dans MotionStudio": "Welcome to MotionStudio",
  "Avant le premier film, l'app télécharge le Chrome qui étudie les sites et contrôle la mise en page de tes films (140 Mo, une seule fois).": "Before your first film, the app downloads the Chrome that analyzes websites and checks your films' layout (140 MB, only once).",
  "Téléchargement de Chrome": "Downloading Chrome",
  "Préparation…": "Preparing…",
  "Réessayer": "Try again",
  "Continuer sans": "Continue without it",
  "Continuer sans Claude Code": "Continue without Claude Code",
  "Tu pourras choisir un abonnement ChatGPT, une clé API ou un modèle local dans les réglages.": "You can choose a ChatGPT subscription, an API key or a local model in the settings.",
  "Chrome est prêt. Ouverture du studio…": "Chrome is ready. Opening the studio…",
  "Chrome est prêt.": "Chrome is ready.",
  "Le téléchargement n'a pas abouti (connexion coupée ?). Sans Chrome, le studio s'ouvre, rend tes films, mais n'étudie pas de nouveau site.": "The download didn't complete (connection lost?). Without Chrome, the studio opens and renders your films, but can't analyze a new website.",
  "Nouvel essai…": "Trying again…",
};

const enAnglais = new URLSearchParams(location.search).get("langue") === "en";
// Textes français affichés sans traduction : lus par le test, invisibles pour l'utilisateur.
window.sansTraduction = [];
window.t = (texte, valeurs = {}) => {
  let r = texte;
  if (enAnglais && texte) {
    if (Object.hasOwn(EN, texte)) r = EN[texte]; else window.sansTraduction.push(texte);
  }
  return r.replace(/\{(\w+)\}/g, (tout, cle) => (cle in valeurs ? String(valeurs[cle]) : tout));
};
// Textes écrits dans le HTML : nœuds de texte et textes d'exemple des champs.
window.traduirePage = (racine) => {
  if (!enAnglais) return;
  const noeuds = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  while (noeuds.nextNode()) {
    const n = noeuds.currentNode;
    const texte = n.data.replace(/\s+/g, " ").trim();
    if (/\p{L}/u.test(texte) && !["SCRIPT", "STYLE"].includes(n.parentElement?.tagName)) n.data = n.data.replace(/\S[\s\S]*\S|\S/, () => window.t(texte));
  }
  for (const c of racine.querySelectorAll("[placeholder]")) if (c.placeholder) c.placeholder = window.t(c.placeholder);
};
if (enAnglais) {
  document.documentElement.lang = "en";
  document.title = document.title === "MotionStudio" ? document.title : window.t(document.title);
  window.traduirePage(document.body);
}
