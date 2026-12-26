// Messages du moteur qui arrivent à l'utilisateur dans le studio (lot 1.4) : erreurs de l'API (studio local et web),
// défauts du contrôle de mise en page, ajustements de durée, problèmes du rendu, travaux en cours. Le moteur les écrit
// en français (journaux, CLI, MCP) ; l'interface anglaise les traduit ici, à l'affichage, sans toucher au moteur. Un
// message inconnu passe tel quel. Pur : studio local, studio web, app.
import type { LangueInterface } from "./langue";

export const NOMS_SCENES_EN: Record<string, string> = {
  ouverture: "Opening", accroche: "Hook", site: "Website", mobile: "Mobile", appareils: "Devices", sections: "Sections",
  image: "Image", video: "Video", points: "Points", chiffre: "Key figure", citation: "Quote", fin: "End",
  libre: "Custom scene", graphique: "Chart", etapes: "Steps", facecam: "Talking head",
};

const TRAVAUX_EN: Record<string, string> = {
  "préparation": "preparing", "voix off": "voice-over", storyboard: "storyboard", "scène libre": "custom scene", variantes: "variants", directions: "visual directions", export: "scene export", pack: "launch pack", modification: "edit",
  "génération": "generating", doublage: "dubbing", "référence": "reference", "bibliothèque": "library", rendu: "rendering",
  "contrôle": "layout check", "visite du site": "website tour", "enregistrement de l'écran": "screen recording", "face caméra": "talking head",
  "nouvelle marque": "new brand", voix: "voices", "téléchargement de whisper": "downloading whisper", transcription: "transcribing",
  "lecture de la prise": "reading the take", montage: "editing", "étude": "website study",
};

const COTES: Record<string, string> = { "à gauche": "on the left", "à droite": "on the right", "en haut": "at the top", "en bas": "at the bottom" };

// Citation française « … » devenue "…" ; le texte cité (du film, du site) ne se traduit pas.
const q = (t: string) => `"${t}"`;
const G = "«\\s?(.+?)\\s?»";

type Regle = [RegExp, (m: RegExpMatchArray, t: (x: string) => string) => string];

/** Raison donnée par la sonde de Chrome (src/rendu/chrome-sonde.ts). */
const raisonChrome = (r: string) => r
  .replace(/^pas de réponse en ([\d,.]+) s$/, (_, n: string) => `no response in ${n.replace(",", ".")} s`)
  .replace(/^lancement impossible : /, "could not start: ")
  .replace(/^la page d'essai n'a pas tourné \(code (.+?)\)?$/, "the test page did not run (code $1)");

const REGLES: Regle[] = [
  // API du studio local (src/serveur/api.ts) et du studio web (src/stockage/api-web.ts, projets.ts, zip.ts).
  [/^jeton du studio absent ou faux$/, () => "studio token missing or wrong: reload the page"],
  [/^contenu JSON attendu \(content-type: application\/json\)$/, () => "JSON body expected (content-type: application/json)"],
  [/^entrée de bibliothèque inconnue$/, () => "unknown library entry"],
  [/^URL attendue \(http ou https\)$/, () => "a URL is expected (http or https)"],
  [/^nom de marque : minuscules, chiffres et tirets$/, () => "brand name: lowercase letters, digits and hyphens"],
  [/^cette marque est déjà en préparation$/, () => "this brand is already being prepared"],
  [new RegExp(`^modèle inconnu ${G}$`), (m) => `unknown template ${q(m[1])}`],
  [/^une marque porte déjà ce nom : choisis-en un autre$/, () => "a brand already has this name: choose another one"],
  [/^article trop court : colle au moins une ou deux phrases$/, () => "article too short: paste at least a sentence or two"],
  [/^ce PDF est protégé par un mot de passe$/, () => "this PDF is password-protected"],
  [/^PDF illisible : fichier abîmé, ou autre chose qu'un PDF$/, () => "unreadable PDF: the file is damaged, or is not a PDF"],
  [/^ce PDF ne contient pas de texte \(c'est sans doute un scan\) : colle le texte à la place$/, () => "this PDF has no text (it is probably a scan): paste the text instead"],
  [/^fichier trop lourd : 50 Mo au plus$/, () => "file too large: 50 MB at most"],
  [/^donne un nom au modèle$/, () => "give the template a name"],
  [/^pas encore de storyboard : rien à garder comme modèle$/, () => "no storyboard yet: nothing to keep as a template"],
  [/^format : 16:9, 4:5, 1:1 ou 9:16$/, () => "format: 16:9, 4:5, 1:1 or 9:16"],
  [/^maquettes : plat ou 3d$/, () => "devices: flat or 3d"],
  [/^URL illisible$/, () => "unreadable URL"],
  [/^nom de film : minuscules, chiffres et tirets$/, () => "film name: lowercase letters, digits and hyphens"],
  [/^ce film est déjà en préparation$/, () => "this film is already being prepared"],
  [new RegExp(`^un film ${G} existe déjà$`), (m) => `a film ${q(m[1])} already exists`],
  // Plafond de dépense du modèle d'IA (src/claude/plafond.ts).
  [/^plafond de dépense du film atteint : ([\d,]+) \$ dépensés ou en cours, appel estimé à ([\d,]+) \$ au plus, plafond de ([\d,]+) \$\. .+$/,
    (m) => `film spending cap reached: $${m[1].replace(",", ".")} spent or in progress, this call estimated at up to $${m[2].replace(",", ".")}, cap of $${m[3].replace(",", ".")}. Raise it in the studio (Film spending) or with "plafondModele" in projet.json.`],
  [/^plafond de dépense du film atteint : ([\d,]+) \$ dépensés ou en cours, prix de (.+) inconnu, plafond de ([\d,]+) \$\. .+$/,
    (m) => `film spending cap reached: $${m[1].replace(",", ".")} spent or in progress, the price of ${m[2]} is unknown, cap of $${m[3].replace(",", ".")}. Raise it in the studio (Film spending) or with "plafondModele" in projet.json.`],
  [new RegExp(`^plafond du modèle d'IA invalide dans (.+?) : ${G}\\. Mets un montant en dollars, 0 pour aucun plafond\\.$`), (m) => `invalid AI model cap in ${m[1]}: ${q(m[2])}. Enter an amount in dollars, 0 for no cap.`],
  [/^projet\.json illisible : le plafond de dépense du film ne peut pas être lu$/, () => "projet.json can't be read, so the film's spending cap is unknown"],
  // Appel perdu, délai, verrou des coûts, Chrome de rendu.
  [/^connexion avec (.+) coupée avant la fin de la réponse \((.*)\)$/s, (m) => `connection to ${m[1]} lost before the end of the response (${m[2]})`],
  [/^réponse d'Anthropic illisible$/, () => "unreadable response from Anthropic"],
  [/^réponse de (.+) illisible \(pas de choices\)$/, (m) => `unreadable response from ${m[1]} (no choices)`],
  [/^Claude Code a échoué : aucune réponse en (\d+) minutes$/, (m) => `Claude Code failed: no response in ${m[1]} minutes`],
  [/^coûts du film verrouillés par un autre processus depuis (\d+) s : réessaie$/, (m) => `film costs locked by another process for ${m[1]} s: try again`],
  [/^le Chrome de rendu ne répond pas \((.+?) : (.+?)\), ni celui de Playwright \((.+)\)\. Contournement : .+$/,
    (m) => `the rendering Chrome is not responding (${m[1]}: ${raisonChrome(m[2])}), nor is Playwright's (${m[3]}). Workaround: MS_CHROME=<path to another chrome-headless-shell>, or restart the machine`],
  [/^le Chrome de rendu ne répond pas \((.+?) : (.+?)\), et aucun chrome-headless-shell de Playwright n'est installé\. Contournement : .+$/,
    (m) => `the rendering Chrome is not responding (${m[1]}: ${raisonChrome(m[2])}), and no Playwright chrome-headless-shell is installed. Workaround: bunx playwright install chromium-headless-shell, then MS_CHROME=<path to chrome-headless-shell>`],
  [/^route inconnue$/, () => "unknown route"],
  [/^film inconnu$/, () => "unknown film"],
  [/^fichier audio inconnu$/, () => "unknown audio file"],
  [/^méthode refusée$/, () => "method not allowed"],
  [/^travail en cours, attends la fin$/, () => "a job is in progress, wait for it to finish"],
  [/^travail en cours : (.+)$/, (m) => `job in progress: ${traduireTravail(m[1], "en")}`],
  [/^fichier attendu \(champ « fichier »\)$/, () => "file expected (\"fichier\" field)"],
  [/^fichier vidéo attendu \(champ « fichier »\)$/, () => "video file expected (\"fichier\" field)"],
  [/^prise attendue : mp4, mov ou m4v \(champ « fichier »\)$/, () => "recording expected: mp4, mov or m4v (\"fichier\" field)"],
  [/^image attendue : png, jpg, webp ou svg$/, () => "image expected: png, jpg, webp or svg"],
  // Vidéos du studio web (lot W6).
  [/^MP4 attendu : la page convertit la vidéo avant de l'envoyer$/, () => "MP4 expected: the page converts the video before sending it"],
  [/^vidéo de plus de (\d+) Mo : raccourcis-la$/, (m) => `video larger than ${m[1]} MB: shorten it`],
  [/^ce fichier n'est pas un MP4$/, () => "this file isn't an MP4"],
  [/^journal des clics illisible$/, () => "unreadable click log"],
  [/^Rendu annulé : les voix manquantes n’ont pas été synthétisées\.$/, () => "Rendering cancelled: the missing voices weren't synthesized."],
  // Lot 0.5 : musique originale et candidats générés dans le studio web.
  [/^Synthèse annulée\.$/, () => "Synthesis cancelled."],
  // Voix et médias du studio web (lots W6 et 0.5, relevés en finitions web).
  [/^Les voix ElevenLabs demandent un service hébergé par toi : règle-le dans Réglages › Service\.$/, () => "ElevenLabs voices need a service you host yourself: set it up under Settings › Service."],
  [/^Cette voix gratuite demande un service hébergé par toi : règle-le dans Réglages › Service\.$/, () => "This free voice needs a service you host yourself: set it up under Settings › Service."],
  [/^Les images, plans et musiques générés demandent un service hébergé par toi : règle-le dans Réglages › Service\.$/, () => "Generated images, clips and music need a service you host yourself: set it up under Settings › Service."],
  [/^Les voix du Mac sont dans l'app de bureau seulement : choisis une voix ElevenLabs ou la voix gratuite\.$/, () => "Mac voices are only in the desktop app: choose an ElevenLabs voice or the free voice."],
  [/^La voix gratuite n'est pas encore choisie \(Piper ou MeloTTS, à l'écoute\)\. En attendant : laisse le film sans voix off, ou branche un service pour les voix ElevenLabs\.$/,
    () => "The free voice hasn't been chosen yet. Meanwhile, leave the film without a voiceover, or plug in a service for ElevenLabs voices."],
  [/^pas de voix gratuite en « (.+) » : choisis une voix ElevenLabs pour cette langue$/, (m) => `no free voice in "${m[1]}": choose an ElevenLabs voice for this language`],
  [/^synthèse refusée \((\d+)\)$/, (m) => `synthesis refused (${m[1]})`],
  [/^whisper dans le navigateur impossible \((.+)\)$/s, (m) => `whisper in the browser failed (${m[1]})`],
  [/^WebGPU indisponible \((.+)\)$/s, (m) => `WebGPU unavailable (${m[1]})`],
  [/^aucune transcription possible \((.+)\)$/s, (m, t) => `no transcription possible (${m[1].split(" ; ").map((r) => {
    const k = r.indexOf(" : ");
    const nom = (k < 0 ? "" : r.slice(0, k)).replace(/\(WebGPU, dans le navigateur\)/, "(WebGPU, in the browser)");
    return k < 0 ? t(r) : `${nom}: ${t(r.slice(k + 3))}`;
  }).join("; ")})`],
  [/^transcription refusée \((\d+)\)$/, (m) => `transcription refused (${m[1]})`],
  [/^pas de storyboard dans ce projet$/, () => "this project has no storyboard"],
  [/^voix off désactivée : choisis une voix d'abord$/, () => "voiceover turned off: choose a voice first"],
  [/^génère d'abord les voix : elles fixent la durée des scènes$/, () => "generate the voices first: they set the scene lengths"],
  [/^candidat introuvable dans le projet : (.+)$/, (m) => `option not found in the project: ${m[1]}`],
  [/^plafond de [\d.]+ (?:USD|EUR) par film atteint pour « (.+) » \(.+\)$/, (m) => `this film reached its spending cap for "${m[1]}"`],
  [/^Rendu annulé : la musique originale n’a pas été générée\.$/, () => "Rendering cancelled: the original music wasn't generated."],
  // Réglages (src/preferences-commun.ts).
  [/^préférence invalide : montant du plafond \((.+) à (.+)\)$/, (m) => `invalid setting: cap amount (${m[1]} to ${m[2]})`],
  [/^préférence invalide : prononciations \((\d+) au plus\)$/, (m) => `invalid setting: pronunciations (${m[1]} at most)`],
  [/^préférence invalide : prononciation : un mot et sa lecture$/, () => "invalid setting: a pronunciation needs a word and how to say it"],
  [/^préférence invalide : (.+)$/, (m) => `invalid setting: ${m[1]}`],
  [/^chemin du candidat attendu$/, () => "candidate path expected"],
  [/^le storyboard a changé ailleurs depuis son ouverture \(MCP, CLI ou autre fenêtre\) : recharge la page avant d’enregistrer$/,
    () => "the storyboard was changed elsewhere since you opened it (MCP, CLI or another window): reload the page before saving"],
  [/^le storyboard a changé ailleurs depuis son ouverture \(autre onglet\) : recharge la page avant d’enregistrer$/,
    () => "the storyboard was changed elsewhere since you opened it (another tab): reload the page before saving"],
  [/^storyboard refusé : (.+)$/s, (m, t) => `storyboard refused: ${m[1].split(" ; ").map(t).join("; ")}`],
  // Finitions web : contrôle de mise en page bloquant dans le studio web (storyboard, retouche).
  [/^mise en page : (.+)$/s, (m, t) => `layout: ${m[1].split(" ; ").map(t).join("; ")}`],
  [/^voix : moteur mac, elevenlabs ou gratuite, et un nom de voix$/, () => "voice: mac, elevenlabs or free engine, and a voice name"],
  // Voix gratuite Piper (lot 0.6) : fenêtre du studio et moteur local.
  [/^nom de voix attendu : voix\/<12 caractères hexadécimaux>\.wav$/, () => "voice name expected: voix/<12 hexadecimal characters>.wav"],
  [/^voix : un WAV de 50 Mo au plus est attendu$/, () => "voice: a WAV of 50 MB at most is expected"],
  [/^voix gratuite inconnue : « (.+) »$/, (m) => `unknown free voice: "${m[1]}"`],
  [/^voix gratuite : rien à dire$/, () => "free voice: nothing to say"],
  [/^voix gratuite : ce texte ne donne aucun son$/, () => "free voice: this text produces no sound"],
  [/^voix gratuite : modèle injoignable \((.*)\)$/s, (m) => `free voice: model unreachable (${m[1]})`],
  [/^voix gratuite : modèle indisponible \((\d+) sur (.+)\)$/, (m) => `free voice: model unavailable (${m[1]} on ${m[2]})`],
  [/^modèle de voix incomplet \((.+) : (\d+) octets reçus sur (\d+)\) : réessaie$/, (m) => `voice model incomplete (${m[1]}: ${m[2]} bytes received out of ${m[3]}): try again`],
  [/^modèle de voix refusé \((.+)\) : l'empreinte ne correspond pas à celle attendue$/, (m) => `voice model rejected (${m[1]}): its fingerprint doesn't match the expected one`],
  [/^modèle de voix absent \((.+)\) et aucune source pour le télécharger : connecte l'app à Internet ou pose-le dans (.+)$/s, (m) => `voice model missing (${m[1]}) and no source to download it from: connect the app to the Internet or put it in ${m[2]}`],
  [/^téléchargement du modèle de voix impossible \((\d+) sur (.+)\)$/, (m) => `voice model download failed (${m[1]} on ${m[2]})`],
  [/^La voix gratuite de cette version passe par le service : utilise le studio web\.$/, () => "The free voice of this version goes through the service: use the web studio."],
  [/^un rendu est déjà en cours \((.+)\) : un seul à la fois$/, (m) => `a render is already running (${m[1]}): one at a time`],
  [/^position (\d+) hors du film \(1 à (\d+)\)$/, (m) => `position ${m[1]} is outside the film (1 to ${m[2]})`],
  [/^intention : décrire ce que la scène montre \(10 caractères au moins\)$/, () => "intent: describe what the scene shows (10 characters at least)"],
  [/^demande vide : écrire ce qu'il faut changer$/, () => "empty request: write what should change"],
  [/^cette demande touche tout le film : (.+)$/s, (m) => `this request affects the whole film: ${m[1]}`],
  [/^seules les scènes image et vidéo se génèrent$/, () => "only image and video scenes can be generated"],
  [/^langue : fr, en, es, de ou it$/, () => "language: fr, en, es, de or it"],
  [new RegExp(`^la version ${G} existe déjà$`), (m) => `version ${q(m[1])} already exists`],
  [/^lien vidéo attendu \(http ou https\)$/, () => "video link expected (http or https)"],
  [/^storyboard de la version (\d+) remis$/, (m) => `storyboard of version ${m[1]} restored`],
  [/^seule une scène libre écrite se garde dans la bibliothèque$/, () => "only a written custom scene can be kept in the library"],
  [new RegExp(`^musique inconnue ${G}$`), (m) => `unknown music ${q(m[1])}`],
  [/^qualité : 720p, 1080p ou 4k$/, () => "quality: 720p, 1080p or 4k"],
  [/^pas encore de storyboard à contrôler$/, () => "no storyboard to check yet"],
  [/^pas d'URL étudiée pour ce film$/, () => "no website studied for this film"],
  [new RegExp(`^durée ${G} : de 15 s à 2 min, ou auto$`), (m) => `duration ${q(m[1])}: from 15 s to 2 min, or auto`],
  [/^création d'un film : (.+) \(ou importer un projet en zip\)$/, (m, t) => `creating a film: ${t(m[1])} (or import a project as a zip)`],
  // Studio web, Claude dans la page (lot W7) : src/stockage/api-web.ts, src/web/projet-web.ts, src/web/claude-projet.ts.
  [/^création d'un film depuis un site : (.+) \(partir d'un brief, ou importer un projet en zip\)$/, (m, t) => `creating a film from a website: ${t(m[1])} (start from a brief, or import a project as a zip)`],
  [/^police du studio indisponible$/, () => "the studio's font is unavailable: reload the page"],
  [/^ce film est déjà en cours \((.+)\)$/, (m) => `this film is already busy (${TRAVAUX_EN[m[1]] ?? m[1]})`],
  [/^un titre ou un brief est attendu$/, () => "a title or a brief is expected"],
  [/^rien à annuler$/, () => "nothing to undo"],
  [new RegExp(`^image introuvable dans le projet : ${G}$`), (m) => `image not found in the project: ${q(m[1])}`],
  [/^aperçu des scènes libres indisponible$/, () => "custom scene preview unavailable"],
  [/^ce film n'a pas encore de storyboard$/, () => "this film has no storyboard yet"],
  [/^ce projet n'a pas d'étude \(etude\.json\)$/, () => "this project has no study (etude.json)"],
  [/^scène libre (\d+) impossible$/, (m) => `custom scene ${m[1]} failed`],
  [/^storyboard impossible après 3 essais : (.+)$/s, (m) => `storyboard failed after 3 attempts: ${m[1]}`],
  [/^demande qui touche tout le film : (.+)$/s, (m) => `this request affects the whole film: ${m[1]}`],
  [/^scène (\d+) hors du film \(1 à (\d+)\)$/, (m) => `scene ${m[1]} is outside the film (1 to ${m[2]})`],
  [/^scène libre : modification impossible$/, () => "custom scene: edit failed"],
  [new RegExp(`^le type de la scène doit rester ${G}$`), (m) => `the scene type must stay ${q(m[1])}`],
  [/^modification impossible après 3 essais : (.+)$/s, (m, t) => `edit failed after 3 attempts: ${m[1].split(" ; ").map(t).join("; ")}`],
  [/^pack : rendre le film d'abord$/, () => "launch pack: render the film first"],
  [/^pack absent : prépare-le d'abord$/, () => "no launch pack yet: prepare it first"],
  [/^réponse vide$/, () => "empty answer"],
  [/^aucune variante valable : (.+)$/s, (m, t) => `no usable variant: ${m[1].split(" ; ").map(t).join("; ")}`],
  [/^aucune direction valable : (.+)$/s, (m, t) => `no usable direction: ${m[1].split(" ; ").map(t).join("; ")}`],
  [/^les variantes se demandent sur l'accroche du film$/, () => "variants are only available for the film's hook"],
  [/^deux variantes identiques$/, () => "two identical variants"],
  // Raisons d'un refus, montrées dans le fil des demandes (lot B4).
  [new RegExp(`^le chiffre ${G} n'apparaît pas dans le site ni dans le brief$`), (m) => `the figure ${q(m[1])} is not on the website or in the brief`],
  [new RegExp(`^mot banni : ${G}$`), (m) => `banned word: ${q(m[1])}`],
  [new RegExp(`^la citation ${G} n'est pas recopiée mot pour mot$`, "s"), (m) => `the quote ${q(m[1])} is not copied word for word`],
  [new RegExp(`^langue inconnue ${G} : (.+)$`), (m) => `unknown language ${q(m[1])}: ${m[2]}`],
  [/^le film est déjà en (.+)$/, (m) => `the film is already in ${m[1]}`],
  [new RegExp(`^le projet ${G} existe déjà : supprime-le d'abord$`), (m) => `project ${q(m[1])} already exists: delete it first`],
  [/^service injoignable \((.+?)\) : (.+)$/s, (m) => `service unreachable (${m[1]}): ${m[2]}`],
  [/^sauvegarde : (.+) contient une clé API Anthropic ; ce fichier n'est pas parti au service, retire la clé du projet$/, (m) => `backup: ${m[1].replace(/«\s?(.+?)\s?»/g, '"$1"')} contains an Anthropic API key; this file was not sent to the service, remove the key from the project`],
  [/^réponse du service illisible$/, () => "unreadable response from the service"],
  [/^adresse d'Anthropic refusée : (.+)$/, (m) => `Anthropic address refused: ${m[1]}`],
  [/^clé API Anthropic attendue \(elle commence par « sk-ant- »\)$/, () => `an Anthropic API key is expected (it starts with "sk-ant-")`],
  [/^clé API invalide : une seule ligne, sans espace$/, () => `invalid API key: a single line, no spaces`],
  [/^pas connecté à un service : le régler dans Réglages › Service$/, () => "not connected to a service: set one up under Settings › Service"],
  [/^aucune clé API Anthropic : la saisir dans les réglages$/, () => "no Anthropic API key: enter it in Settings"],
  [/^requête vers le service refusée : elle porte une clé Anthropic \((.+)\)\. La clé du client ne part jamais au service ; retire-la du texte\.$/, (m) => `request to the service refused: it carries an Anthropic key (${({ "en-tête x-api-key": "x-api-key header", "en-tête": "header", "corps de la requête": "request body" } as Record<string, string>)[m[1]] ?? m[1]}). Your key is never sent to the service; remove it from the text.`],
  // Étude d'un site par le service (lot W5) : studio web (src/web/etude-web.ts, src/stockage/api-web.ts), messages du
  // service (src/etude/blocage.ts, service/src/etude.ts).
  [/^URL attendue \(http ou https\), ou un film sans site$/, () => "a URL is expected (http or https), or a film without a website"],
  [/^(.+) Aucun crédit débité \(solde : (\d+)\)\.$/s, (m, t) => `${t(m[1])} No credits charged (balance: ${m[2]}).`],
  [/^Le service Motion Studio ne répond pas \((.+)\) : vérifie la connexion, puis relance\.$/s, (m) => `The Motion Studio service isn't responding (${m[1]}): check your connection, then try again.`],
  [/^étude refusée par le service \(erreur (\d+)\)$/, (m) => `study refused by the service (error ${m[1]})`],
  [/^réponse du service illisible \(étude\)$/, () => "unreadable response from the service (study)"],
  [/^fichier d'étude inattendu : (.+)$/, (m) => `unexpected study file: ${m[1]}`],
  [/^fichier de l'étude introuvable \((.+)\) : relance l'étude$/, (m) => `study file not found (${m[1]}): run the study again`],
  [/^L'étude d'une adresse de site se fait dans l'app de bureau MotionStudio \(ou avec un service hébergé par toi, dans Réglages › Service\)\. Ici, pars d'un brief\.$/, () => "Studying a site address happens in the MotionStudio desktop app (or with a service you host yourself, under Settings › Service). Here, start from a brief."],
  [/^Adresse illisible : colle l'adresse complète du site, par exemple https:\/\/exemple\.fr\.$/, () => "Unreadable address: paste the website's full address, for example https://example.com."],
  [/^Adresse refusée : seules les adresses http ou https d'un site public s'étudient\.$/, () => "Address refused: only http or https addresses of a public website can be studied."],
  [/^Adresse refusée : pas d'identifiant ni de mot de passe dans l'adresse\.$/, () => "Address refused: no username or password in the address."],
  [/^Adresse refusée : seule l'adresse d'un site public s'étudie \(pas un réseau local ni une adresse interne\)\.$/, () => "Address refused: only a public website can be studied (not a local network or an internal address)."],
  [/^Le site (\S+) bloque les robots \(protection (.+?)\) : l'étude ne peut pas le lire\. Pars d'un brief, puis ajoute tes captures et ton logo à la main\.$/,
    (m) => `${m[1]} blocks robots (${m[2] === "par captcha" ? "captcha" : m[2]} protection): the study can't read it. Start from a brief, then add your screenshots and logo by hand.`],
  [/^Le site (\S+) refuse l'étude \(erreur (\d+)\) : il bloque sans doute les robots\. Pars d'un brief, puis ajoute tes captures et ton logo à la main\.$/,
    (m) => `${m[1]} refused the study (error ${m[2]}): it probably blocks robots. Start from a brief, then add your screenshots and logo by hand.`],
  [/^Le site (\S+) a répondu par une erreur (\d+)( \(page introuvable\)| \(panne du site\))? : vérifie l'adresse ou réessaie plus tard\.$/,
    (m) => `${m[1]} answered with error ${m[2]}${m[3] ? (m[3].includes("introuvable") ? " (page not found)" : " (site outage)") : ""}: check the address or try again later.`],
  [/^Le site (\S+) est introuvable \(nom de domaine inconnu\) : vérifie l'adresse\.$/, (m) => `${m[1]} can't be found (unknown domain name): check the address.`],
  [/^Le site (\S+) a mis trop longtemps à s'afficher : réessaie, ou pars d'un brief\.$/, (m) => `${m[1]} took too long to load: try again, or start from a brief.`],
  [/^Le site (\S+) présente un certificat de sécurité invalide : l'étude ne peut pas l'ouvrir\.$/, (m) => `${m[1]} has an invalid security certificate: the study can't open it.`],
  [/^Le site (\S+) ne répond pas : vérifie l'adresse ou réessaie plus tard\.$/, (m) => `${m[1]} isn't responding: check the address or try again later.`],
  [/^Le site (\S+) a refusé l'ouverture de sa page : il bloque sans doute les robots\. Pars d'un brief\.$/, (m) => `${m[1]} refused to open its page: it probably blocks robots. Start from a brief.`],
  [/^Le service d'étude des sites est saturé pour l'instant : réessaie dans une minute\.$/, () => "The website study service is busy right now: try again in a minute."],
  [/^L'étude de (\S+) a échoué \((.+)\)\. Réessaie, ou pars d'un brief\.$/s, (m) => `The study of ${m[1]} failed (${m[2]}). Try again, or start from a brief.`],
  [/^L'étude de (\S+) a dépassé (\d+) s : le site est trop lent\. Réessayez, ou partez d'un brief\.$/, (m) => `The study of ${m[1]} took more than ${m[2]} s: the website is too slow. Try again, or start from a brief.`],
  [/^L'étude des sites n'est pas branchée sur ce service \((Browser Run absent|stockage absent)\)\.$/, (m) => `Website studies aren't set up on this service (${m[1] === "stockage absent" ? "no storage" : "no Browser Run"}).`],
  [/^étude de plus de (\d+) Mo$/, (m) => `study larger than ${m[1]} MB`],
  [/^clé d'idempotence manquante ou invalide$/, () => "missing or invalid idempotency key"],
  [/^cette étude est déjà en cours$/, () => "this study is already running"],
  [/^cette étude vient d'échouer dans un autre envoi : relancez-la$/, () => "this study just failed in another request: run it again"],
  [/^Plafond de dépense du jour atteint pour ce compte \(([\d.]+) \$\)\. Aucun crédit n'a été débité\. (?:Réessayez|Réessaie) demain\.$/, (m) => `This account reached its daily spending cap ($${m[1]}). No credits were charged. Try again tomorrow.`],
  [/^Crédits insuffisants : (\d+) nécessaires?, (\d+) restants?\.$/, (m) => `Not enough credits: ${m[1]} needed, ${m[2]} left.`],
  // Finitions web : erreurs du service écrites par le studio d'après leur code (src/i18n/erreurs-service.ts), sans dollars.
  [/^Plafond de dépense du jour atteint pour ce compte\. Aucun crédit n'a été débité\. (?:Réessayez|Réessaie) demain\.$/, () => "This account reached its daily spending cap. No credits were charged. Try again tomorrow."],
  [/^Le service a atteint son plafond de dépense Claude du mois\. Aucun crédit n'a été débité\. (?:Réessayez|Réessaie) le mois prochain, ou (?:passez|passe) en mode « clé API personnelle » dans les réglages\.$/,
    () => "The service reached its monthly Claude spending cap. No credits were charged. Try again next month, or switch to \"personal API key\" mode in the settings."],
  [/^Le service a atteint son plafond mensuel (Gemini|Replicate|ElevenLabs)\. Aucun crédit n'a été débité\. (?:Réessayez|Réessaie) le mois prochain\.$/,
    (m) => `The service reached its monthly ${m[1]} cap. No credits were charged. Try again next month.`],
  [/^Si cette adresse peut se connecter à ce service, un lien de connexion part dans un instant\.$/, () => "If this address can sign in to this service, a sign-in link is on its way."],
  [/^Une clé API ne doit jamais être envoyée au service MotionStudio : elle reste dans le navigateur ou dans l'app\.$/, () => "An API key must never be sent to the MotionStudio service: it stays in your browser or in the app."],
  [/^Données invalides pour la route (\w+) : vérifiez les données envoyées\.$/, (m) => `Invalid data for the ${m[1]} route: check the data sent.`],
  [/^Claude n'est pas configuré sur ce service \(clé Anthropic absente\) : utilise ta propre clé Anthropic \(Réglages › Claude\)\. Rien n'a été débité\.$/, () => "Claude isn't configured on this service (Anthropic key missing): use your own Anthropic key (Settings › Claude). Nothing was charged."],
  [/^La musique générée n'est pas configurée sur ce service \(clé Gemini absente\)\.$/, () => "Generated music isn't configured on this service (Gemini key missing)."],
  [/^Les images générées ne sont pas configurées sur ce service \(clé Gemini absente\)\.$/, () => "Generated images aren't configured on this service (Gemini key missing)."],
  [/^Les plans vidéo générés ne sont pas configurés sur ce service \(jeton Replicate absent\)\.$/, () => "Generated video shots aren't configured on this service (Replicate token missing)."],
  [/^Les voix ElevenLabs ne sont pas configurées sur ce service \(clé ElevenLabs absente\) : la voix gratuite reste disponible\.$/, () => "ElevenLabs voices aren't configured on this service (ElevenLabs key missing): the free voice is still available."],
  [/^Le paiement n'est pas configuré sur ce service\.$/, () => "Payment isn't configured on this service."],
  [/^Session expirée ou absente : (?:reconnectez-vous|reconnecte-toi) par le lien reçu par mail\.$/, () => "Session expired or missing: sign in again with the link you received by email."],
  [/^La réponse est arrivée après l'expiration de l'appel\. Aucun crédit n'a été débité ; (?:relancez|relance) la demande\.$/, () => "The answer arrived after the request expired. No credits were charged; try again."],
  [/^Cette demande est déjà en cours : (?:attendez|attends) sa fin ou (?:relancez|relance)-la dans un instant\.$/, () => "This request is already in progress: wait for it to finish or try again in a moment."],
  [/^réponse coupée au plafond de (\d+) jetons de sortie$/, (m) => `response cut off at the ${m[1]} output token limit`],
  [/^(Claude|ElevenLabs) n'a pas répondu(?: \((.+)\))?\. Crédits rendus(?: \(solde : (\d+)\))?\.$/s,
    (m, t) => `${m[1]} didn't answer${m[2] ? ` (${t(m[2])})` : ""}. Credits refunded${m[3] ? ` (balance: ${m[3]})` : ""}.`],
  [/^Film de (\d+) à (\d+) s demandé : le forfait (.+) s'arrête à (\d+) s\. (?:Choisissez|Choisis) une durée plus courte ou (?:changez|change) de forfait\. Aucun crédit n'a été débité\.$/,
    (m) => `A ${m[1]} to ${m[2]} s film was requested: the ${m[3]} plan stops at ${m[4]} s. Choose a shorter length or change plans. No credits were charged.`],
  [/^étude refusée pour l'instant, réessayez$/, () => "study refused for now, try again"],
  [/^L'étude est arrivée après l'expiration de l'appel\. Aucun crédit n'a été débité ; relancez-la\.$/, () => "The study arrived after the request expired. No credits were charged; run it again."],
  [/^fichier d'étude invalide$/, () => "invalid study file"],
  [/^fichier d'étude introuvable \(gardé (\d+) h\) : relancez l'étude$/, (m) => `study file not found (kept ${m[1]} h): run the study again`],
  [/^La visite de (\S+) n'a donné aucune image : réessayez\.$/, (m) => `The tour of ${m[1]} produced no frames: try again.`],
  [/^visite refusée par le service \(erreur (\d+)\)$/, (m) => `tour refused by the service (error ${m[1]})`],
  [/^la visite n'a aucune image$/, () => "the tour has no frames"],
  [/^assemblage de la visite vide$/, () => "the assembled tour is empty"],
  [/^Trop d'études et de visites \((\d+) par heure en tout\) : réessayez dans une heure\.$/, (m) => `Too many studies and tours (${m[1]} per hour in total): try again in an hour.`],
  [/^Adresse refusée : port non permis \(80, 443, 8080 ou 8443 seulement\)\.$/, () => "Address refused: port not allowed (80, 443, 8080 or 8443 only)."],
  [/^Le site (\S+) renvoie vers une adresse refusée \((.+)\) : seule l'adresse d'un site public s'étudie\.$/s, (m) => `${m[1]} redirects to a refused address (${m[2]}): only a public website can be studied.`],
  [/^étude de (\S+) par le service \(Browser Run\)…$/, (m) => `studying ${m[1]} through the service (Browser Run)…`],
  [/^étude de (\S+) à lancer par la page…$/, (m) => `study of ${m[1]} waiting for the page…`],
  // Film de référence par lien, par le service (lot W8) : studio web (src/web/reference-web.ts, src/web/plans-web.ts) et messages
  // du service (service/src/reference.ts, src/reference/echecs.ts).
  [/^téléchargement refusé par le service \(erreur (\d+)\)$/, (m) => `download refused by the service (error ${m[1]})`],
  [/^réponse du service illisible \(référence\)$/, () => "unreadable response from the service (reference)"],
  [/^vidéo de référence introuvable : relance le téléchargement$/, () => "reference video not found: run the download again"],
  [/^la fiche de la référence n'a pas pu être écrite \((.+)\)$/s, (m) => `the reference summary could not be written (${m[1]})`],
  [/^Le film de référence par lien demande un service hébergé par toi \(Réglages › Service\) : importe plutôt le fichier de la vidéo\.$/, () => "A reference film by link needs a service you host yourself (Settings › Service): import the video file instead."],
  [/^Cette vidéo ne se lit pas dans le navigateur : importe-la en MP4 \(H\.264\)\.$/, () => "This video can't be played in the browser: import it as MP4 (H.264)."],
  [/^lecture de la vidéo impossible$/, () => "can't read the video"],
  [/^La vidéo de référence dépasse (\d+) minutes : coupe-la, ou importe un extrait\.$/, (m) => `The reference video is longer than ${m[1]} minutes: trim it, or import an excerpt.`],
  [/^La vidéo de référence dépasse (\d+) Mo : coupe-la, ou importe un extrait\.$/, (m) => `The reference video is larger than ${m[1]} MB: trim it, or import an excerpt.`],
  [/^Le site (\S+) refuse le téléchargement depuis nos serveurs \(protection contre les robots, ou limite atteinte\)\. Réessaie plus tard\. Importe plutôt le fichier de la vidéo\.$/,
    (m) => `${m[1]} refuses downloads from our servers (bot protection, or a limit was reached). Try again later. Import the video file instead.`],
  [/^La vidéo de (\S+) est privée ou demande un compte\. Importe plutôt le fichier de la vidéo\.$/, (m) => `The video on ${m[1]} is private or requires an account. Import the video file instead.`],
  [/^La vidéo de (\S+) dépasse (\d+) minutes ou (\d+) Mo : coupe-la, ou importe un extrait\.$/, (m) => `The video on ${m[1]} is longer than ${m[2]} minutes or larger than ${m[3]} MB: trim it, or import an excerpt.`],
  [/^Aucune vidéo trouvée à ce lien \((\S+)\) : vérifie l'adresse\. Importe plutôt le fichier de la vidéo\.$/, (m) => `No video found at this link (${m[1]}): check the address. Import the video file instead.`],
  [/^Le téléchargement depuis (\S+) a échoué\. Réessaie, ou importe le fichier de la vidéo\.$/, (m) => `The download from ${m[1]} failed. Try again, or import the video file.`],
  [/^Le téléchargement depuis (\S+) a dépassé (\d+) s : réessayez, ou importez le fichier de la vidéo\.$/, (m) => `The download from ${m[1]} took more than ${m[2]} s: try again, or import the video file.`],
  [/^Le service de téléchargement des vidéos n'a pas répondu \((.+)\) : réessayez dans un instant, ou importez le fichier de la vidéo\.$/s, (m, t) => `The video download service didn't respond (${t(m[1])}): try again in a moment, or import the video file.`],
  [/^le conteneur n'a pas répondu en (\d+) s$/, (m) => `the container didn't respond within ${m[1]} s`],
  [/^le conteneur a répondu (\d+)$/, (m) => `the container answered ${m[1]}`],
  [/^conteneur absent$/, () => "no container"],
  [/^Trop de téléchargements de vidéos de référence \((\d+) par heure\) : réessayez dans une heure\.$/, (m) => `Too many reference video downloads (${m[1]} per hour): try again in an hour.`],
  [/^Le film de référence par lien n'est pas branché sur ce service \(stockage absent\)\.$/, () => "Reference films by link aren't set up on this service (no storage)."],
  [/^ce téléchargement est déjà en cours$/, () => "this download is already running"],
  [/^ce téléchargement vient d'échouer dans un autre envoi : relancez-le$/, () => "this download just failed in another request: run it again"],
  [/^Le téléchargement est arrivé après l'expiration de l'appel\. Aucun crédit n'a été débité ; relancez-le\.$/, () => "The download arrived after the call expired. No credits were charged; run it again."],
  [/^pas encore dans la version web : à faire dans le studio de l'app de bureau$/, () => "not in the web version yet: use the studio in the desktop app"],
  [/^nom de projet illisible$/, () => "unreadable project name"],
  [/^import refusé : (.+)$/s, (m, t) => `import refused: ${t(m[1])}`],
  [/^ce zip n'est pas un projet Motion Studio \(ni storyboard\.json ni etude\.json\)$/, () => "this zip is not a Motion Studio project (no storyboard.json or etude.json)"],
  [/^zip illisible \(fin de répertoire absente\)$/, () => "unreadable zip (end of central directory missing)"],
  [/^zip illisible \(répertoire central\)$/, () => "unreadable zip (central directory)"],
  [/^zip trop lourd \(plus de (\d+) Mo une fois ouvert\)$/, (m) => `zip too large (more than ${m[1]} MB once unpacked)`],
  [/^zip : compression (\d+) non prise en charge$/, (m) => `zip: compression method ${m[1]} not supported`],
  [new RegExp(`^zip abîmé : ${G}(.*)$`), (m) => `damaged zip: ${q(m[1])}${m[2] ? " (longer than its stated size)" : ""}`],
  [/^projet trop lourd pour un zip simple \(4 Go\)$/, () => "project too large for a plain zip (4 GB)"],
  [/^le cadre de rendu ne répond pas$/, () => "the render frame is not responding"],
  // Rendu dans la page du studio web (ui/src/rendu-web.ts, ui/rendu/main.ts).
  [/^pas d'origine distincte pour le cadre de rendu : rendu refusé$/, () => "no separate origin for the render frame: render refused"],
  [/^rendu sans progression depuis (\d+) s : boucle infinie ou calcul trop long dans une scène ; cadre retiré$/,
    (m) => `the render made no progress for ${m[1]} s: an endless loop or too much computing in a scene; frame removed`],
  [/^rendu plus long que (\d+) min ; cadre retiré$/, (m) => `the render took longer than ${m[1]} min; frame removed`],
  [/^le cadre de rendu a quitté sa page \(navigation\) ; rendu arrêté, cadre détruit$/, () => "the render frame left its page (navigation); render stopped, frame destroyed"],
  [new RegExp(`^bruitage absent : ${G}$`), (m) => `sound effect missing: ${q(m[1])}`],
  [/^erreur (\d+)$/, (m) => `error ${m[1]}`],
  // Réglages du studio web : où vivent les projets.
  [/^navigateur \(OPFS\)$/, () => "browser (OPFS)"],
  // Fichiers d'un film (src/rendu/preparer.ts).
  [new RegExp(`^fichier introuvable : ${G}$`), (m) => `file not found: ${q(m[1])}`],
  [new RegExp(`^bruitage introuvable : ${G}$`), (m) => `sound effect not found: ${q(m[1])}`],
  [new RegExp(`^${G} sort du dossier du film$`), (m) => `${q(m[1])} is outside the film folder`],
  [new RegExp(`^scène libre ${G} sans code : lancer ms libre$`), (m) => `custom scene ${q(m[1])} has no code yet: write it first`],
  // Contrôle de mise en page (src/film/mise-en-page.ts, decrireDefaut).
  [new RegExp(`^scène (\\d+) : le texte ${G} chevauche ${G}, raccourcis l’un des deux$`), (m) => `scene ${m[1]}: the text ${q(m[2])} overlaps ${q(m[3])}, shorten one of them`],
  [new RegExp(`^scène (\\d+) : le mot ${G} est coupé en deux lignes dans ${G}, raccourcis le texte ou choisis un mot plus court$`),
    (m) => `scene ${m[1]}: the word ${q(m[2])} is split across two lines in ${q(m[3])}, shorten the text or pick a shorter word`],
  [new RegExp(`^scène (\\d+) : la pastille des sous-titres recouvre ${G} \\((\\d+) px\\), remonte-le au-dessus des sous-titres \\(scène libre : rien sous useZone\\(\\)\\.bas\\)$`),
    (m) => `scene ${m[1]}: the subtitle box covers ${q(m[2])} (${m[3]} px), move it above the subtitles (custom scene: nothing below useZone().bas)`],
  [new RegExp(`^scène (\\d+) : le texte ${G} sort du cadre (à gauche|à droite|en haut|en bas) \\((\\d+) px\\), raccourcis-le$`),
    (m) => `scene ${m[1]}: the text ${q(m[2])} goes outside the frame ${COTES[m[3]]} (${m[4]} px), shorten it`],
  [new RegExp(`^scène (\\d+) : le texte ${G} est coupé (à gauche|à droite|en haut|en bas) par son cadre \\((\\d+) px\\), raccourcis-le$`),
    (m) => `scene ${m[1]}: the text ${q(m[2])} is cut off ${COTES[m[3]]} by its box (${m[4]} px), shorten it`],
  [new RegExp(`^scène (\\d+) : le texte ${G} passe sous (l’en-tête|les boutons|la légende) de (.+)$`),
    (m) => `scene ${m[1]}: the text ${q(m[2])} sits under the ${{ "l’en-tête": "header", "les boutons": "buttons", "la légende": "caption" }[m[3]]} of ${m[4].replace(" et ", " and ")}`],
  [/^scène (\d+) : (.+)$/s, (m, t) => `scene ${m[1]}: ${t(m[2])}`],
  // Ajustements de durée à l'enregistrement (src/storyboard/controles.ts).
  [/^scène (\d+) \((\w+)\) : ([\d.]+) s (portée|ramenée) à ([\d.]+) s pour (la lecture|le rythme)$/,
    (m) => `scene ${m[1]} (${(NOMS_SCENES_EN[m[2]] ?? m[2]).toLowerCase()}): ${m[3]} s ${m[4] === "portée" ? "raised" : "brought down"} to ${m[5]} s for ${m[6] === "la lecture" ? "reading" : "pace"}`],
  // Problèmes du rendu (src/controle.ts, src/rendu/son.ts, rendre.ts).
  [/^(-?[\d.]+) LUFS intégrés, hors de -16 à -14$/, (m) => `${m[1]} LUFS integrated, outside -16 to -14`],
  [/^crête à (-?[\d.]+) dBTP, au-dessus de -1$/, (m) => `peak at ${m[1]} dBTP, above -1`],
  [/^son illisible$/, () => "unreadable audio"],
  [/^mise au niveau du son impossible$/, () => "audio levelling failed"],
  [/^(\d+) images au lieu de (\d+)$/, (m) => `${m[1]} frames instead of ${m[2]}`],
  [/^(\d+x\d+) au lieu de (\d+x\d+)$/, (m) => `${m[1]} instead of ${m[2]}`],
  [/^fichier de (\d+) octets, rendu suspect$/, (m) => `${m[1]}-byte file, suspicious render`],
  [/^conteneur de ([\d.]+) s pour une vidéo de ([\d.]+) s$/, (m) => `${m[1]} s container for a ${m[2]} s video`],
  [/^scène libre : (.+)$/s, (m) => `custom scene: ${m[1]}`],
];

/** Message du moteur pour l'interface : en français tel quel ; en anglais traduit s'il est connu, sinon tel quel. */
export function traduireMessage(message: string, langue: LangueInterface): string {
  if (langue === "fr") return message;
  const t = (x: string): string => {
    for (const [motif, f] of REGLES) {
      const m = x.match(motif);
      if (m) return f(m, t);
    }
    return x;
  };
  return t(message.trim());
}

export function traduireTravail(type: string, langue: LangueInterface): string {
  return langue === "fr" ? type : TRAVAUX_EN[type] ?? type;
}

// Lignes de progression les plus vues pendant un travail ; le reste du journal (refus de Claude, détails) reste en
// français, comme les journaux.
const JOURNAL: Regle[] = [
  [/^(\s*)avertissement : prix de (.+) inconnu, le plafond de dépense du film ne compte que les coûts annoncés par le fournisseur$/, (m) => `${m[1]}warning: the price of ${m[2]} is unknown, so the film's spending cap only counts the costs its provider reports`],
  [/^(\s*)navigateur de Playwright absent : l'étude prend le Chrome du rendu .+$/, (m) => `${m[1]}Playwright's browser is missing: the study uses the rendering Chrome (downloaded once, about 140 MB)`],
  [/^(\s*)Chrome de Remotion sans réponse \((.+?)\) : rendu avec le chrome-headless-shell de Playwright, (.+)$/, (m) => `${m[1]}Remotion's Chrome is not responding (${raisonChrome(m[2])}): rendering with Playwright's chrome-headless-shell, ${m[3]}`],
  [/^(\s*)storyboard gardé, scènes libres à écrire$/, (m) => `${m[1]}storyboard kept, custom scenes still to be written`],
  [/^(\s*)rendu (\d+) %$/, (m) => `${m[1]}render ${m[2]} %`],
  [/^(\s*)étude de (\S+)…$/, (m) => `${m[1]}studying ${m[2]}…`],
  [/^(\s*)storyboard : essai (\d+)\/(\d+), .+…$/, (m) => `${m[1]}storyboard: attempt ${m[2]}/${m[3]}…`],
  [/^(\s*)retouche de la scène (\d+) : essai (\d+)\/(\d+), appel (?:à Claude|au modèle( .+)?)…$/, (m) => `${m[1]}editing scene ${m[2]}: attempt ${m[3]}/${m[4]}, asking ${m[0].includes("appel à Claude") ? "Claude" : `the model${m[5] ?? ""}`}…`],
  [/^(\s*)pack : extrait GIF…$/, (m) => `${m[1]}launch pack: GIF…`],
  [/^(\s*)pack : (\d+) images…$/, (m) => `${m[1]}launch pack: ${m[2]} images…`],
  [/^(\s*)pack : texte du post…$/, (m) => `${m[1]}launch pack: post text…`],
  [/^directions visuelles : appel (\d+)\/(\d+)…$/, (m) => `visual directions: request ${m[1]}/${m[2]}…`],
  [/^(\s*)direction refusée : (.+)$/s, (m) => `${m[1]}direction refused: ${traduireMessage(m[2], "en")}`],
  [/^« (.+?) » : (direction déjà proposée|police « (.+) » absente de Google Fonts, ou trop commune)$/, (m) => (m[3] ? `“${m[1]}”: font “${m[3]}” is not on Google Fonts, or is too common` : `“${m[1]}”: already suggested`)],
  [/^(\d+) directions? à comparer$/, (m) => `${m[1]} direction${m[1] === "1" ? "" : "s"} to compare`],
  [/^(\s*)variantes de la scène (\d+) : appel (\d+)\/(\d+)…$/, (m) => `${m[1]}variants of scene ${m[2]}: request ${m[3]}/${m[4]}…`],
  [/^(\s*)variante refusée : (.+)$/s, (m) => `${m[1]}variant refused: ${traduireMessage(m[2], "en")}`],
  [/^(\s*)(\d+) variantes? à comparer$/, (m) => `${m[1]}${m[2]} variant${m[2] === "1" ? "" : "s"} to compare`],
  [/^(\s*)scène libre (\d+), essai (\d+)\/(\d+) \(([^)]+)\) : .+…$/, (m) => `${m[1]}custom scene ${m[2]}, attempt ${m[3]}/${m[4]} (${m[5]})…`],
  [/^(\s*)scène libre (\d+) acceptée \(essai (\d+), ([^)]+)\) : (.+)$/, (m) => `${m[1]}custom scene ${m[2]} accepted (attempt ${m[3]}, ${m[4]}): ${m[5]}`],
  [/^(\s*)enregistrement de l'écran pendant (\d+) s…$/, (m) => `${m[1]}recording the screen for ${m[2]} s…`],
];

export function traduireLigneJournal(ligne: string, langue: LangueInterface): string {
  if (langue === "fr") return ligne;
  for (const [motif, f] of JOURNAL) {
    const m = ligne.match(motif);
    if (m) return f(m, (x) => x);
  }
  // Fin d'un travail en échec : l'erreur, si elle est connue.
  const e = /^(échec|erreur) : (.+)$/.exec(ligne);
  const connue = e && traduireMessage(e[2], langue);
  if (e && connue !== e[2]) return `${e[1] === "échec" ? "failed" : "error"}: ${connue}`;
  return ligne;
}

/** Crédit d'une musique, à recopier dans la description d'une vidéo. */
export function traduireCredit(credit: string, langue: LangueInterface): string {
  if (langue === "fr") return credit;
  if (credit === "Musique générée par Lyria (Google), via treg") return "Music generated by Lyria (Google), via treg";
  return credit.replace(new RegExp(G, "g"), (_, t) => q(t)).replace(/, licence (CC [\w .-]+)$/, ", licensed under $1");
}
