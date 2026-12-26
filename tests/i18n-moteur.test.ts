// Lot 1.4 : messages du moteur montrés dans le studio (erreurs de l'API, contrôle de mise en page, ajustements, problèmes
// du rendu, travaux en cours), traduits pour l'interface anglaise. Les journaux restent en français ; en français, le
// message passe tel quel.
import { describe, expect, test } from "bun:test";
import { decrireDefaut } from "../src/film/mise-en-page";
import { ajusterDurees } from "../src/storyboard/controles";
import { controlerSon } from "../src/rendu/son";
import { lireDuree } from "../src/modeles";
import { CREDIT_LYRIA } from "../src/musique/generer";
import { choisirChromeDuRendu } from "../src/rendu/chrome-sonde";
import { traduireCredit, traduireLigneJournal, traduireMessage, traduireTravail } from "../src/i18n/moteur";

// Indices d'un texte français resté tel quel : lettres accentuées, guillemets français, mots courants.
const FRANCAIS = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|et|est|pour|avec|sans|dans|sur|au|aux|ou|un|ce|cette|pas|déjà)\b/i;

describe("messages du moteur en anglais", () => {
  test("en français, rien ne change", () => {
    expect(traduireMessage("film inconnu", "fr")).toBe("film inconnu");
    expect(traduireTravail("rendu", "fr")).toBe("rendu");
  });

  test("Chrome de rendu muet : les vrais messages, avec et sans celui de Playwright", async () => {
    for (const raison of ["pas de réponse en 5 s", "lancement impossible : ENOENT", "la page d'essai n'a pas tourné (code 1)"])
      for (const pw of ["/pw/shell", null]) {
        const e = await choisirChromeDuRendu({ chromeRemotion: "/r/shell", sonder: async () => ({ ok: false, raison }), playwright: () => pw }).catch((x) => x) as Error;
        const en = traduireMessage(e.message, "en");
        expect(en).toStartWith("the rendering Chrome is not responding (/r/shell: ");
        expect(en).not.toMatch(FRANCAIS);
      }
    const { note } = await choisirChromeDuRendu({ chromeRemotion: "/r", sonder: async (c) => (c === "/r" ? { ok: false, raison: "pas de réponse en 5 s" } : { ok: true, ms: 1 }), playwright: () => "/pw" });
    expect(traduireLigneJournal(note!, "en")).toBe("Remotion's Chrome is not responding (no response in 5 s): rendering with Playwright's chrome-headless-shell, /pw");
  });

  test("erreurs de l'API du studio local et du studio web", () => {
    const cas: [string, string][] = [
      ["film inconnu", "unknown film"],
      ["connexion avec OpenAI coupée avant la fin de la réponse (socket)", "connection to OpenAI lost before the end of the response (socket)"],
      ["réponse d'Anthropic illisible", "unreadable response from Anthropic"],
      ["réponse de OpenAI illisible (pas de choices)", "unreadable response from OpenAI (no choices)"],
      ["Claude Code a échoué : aucune réponse en 15 minutes", "Claude Code failed: no response in 15 minutes"],
      ["coûts du film verrouillés par un autre processus depuis 30 s : réessaie", "film costs locked by another process for 30 s: try again"],
      // Voix gratuite Piper (lot 0.6)
      ["voix : moteur mac, elevenlabs ou gratuite, et un nom de voix", "voice: mac, elevenlabs or free engine, and a voice name"],
      ["nom de voix attendu : voix/<12 caractères hexadécimaux>.wav", "voice name expected: voix/<12 hexadecimal characters>.wav"],
      ["voix : un WAV de 50 Mo au plus est attendu", "voice: a WAV of 50 MB at most is expected"],
      ["voix gratuite inconnue : « fr_FR-x »", "unknown free voice: \"fr_FR-x\""],
      ["voix gratuite : ce texte ne donne aucun son", "free voice: this text produces no sound"],
      ["voix gratuite : modèle indisponible (404 sur fr_FR-siwis-medium.onnx)", "free voice: model unavailable (404 on fr_FR-siwis-medium.onnx)"],
      ["modèle de voix incomplet (a.onnx : 10 octets reçus sur 20) : réessaie", "voice model incomplete (a.onnx: 10 bytes received out of 20): try again"],
      ["modèle de voix refusé (a.onnx) : l'empreinte ne correspond pas à celle attendue", "voice model rejected (a.onnx): its fingerprint doesn't match the expected one"],
      ["vidéo de plus de 500 Mo : raccourcis-la", "video larger than 500 MB: shorten it"],
      ["ce fichier n'est pas un MP4", "this file isn't an MP4"],
      ["Rendu annulé : les voix manquantes n’ont pas été synthétisées.", "Rendering cancelled: the missing voices weren't synthesized."],
      ["Rendu annulé : la musique originale n’a pas été générée.", "Rendering cancelled: the original music wasn't generated."],
      ["chemin du candidat attendu", "candidate path expected"],
      ["jeton du studio absent ou faux", "studio token missing or wrong: reload the page"],
      ["URL attendue (http ou https)", "a URL is expected (http or https)"],
      ["modèle inconnu « pub »", "unknown template \"pub\""],
      ["un film « mon-film » existe déjà", "a film \"mon-film\" already exists"],
      ["un rendu est déjà en cours (autre) : un seul à la fois", "a render is already running (autre): one at a time"],
      ["travail en cours : voix off", "job in progress: voice-over"],
      ["position 9 hors du film (1 à 7)", "position 9 is outside the film (1 to 7)"],
      ["le storyboard a changé ailleurs depuis son ouverture (MCP, CLI ou autre fenêtre) : recharge la page avant d’enregistrer",
        "the storyboard was changed elsewhere since you opened it (MCP, CLI or another window): reload the page before saving"],
      ["le storyboard a changé ailleurs depuis son ouverture (autre onglet) : recharge la page avant d’enregistrer",
        "the storyboard was changed elsewhere since you opened it (another tab): reload the page before saving"],
      ["storyboard refusé : fichier introuvable : « images/a.png » ; « ../x.png » sort du dossier du film",
        "storyboard refused: file not found: \"images/a.png\"; \"../x.png\" is outside the film folder"],
      ["mise en page : scène 1 : le texte « Bonjour » sort du cadre à droite (12 px), raccourcis-le ; scène 2 : le texte « A » est coupé en bas par son cadre (3 px), raccourcis-le",
        "layout: scene 1: the text \"Bonjour\" goes outside the frame on the right (12 px), shorten it; scene 2: the text \"A\" is cut off at the bottom by its box (3 px), shorten it"],
      ["pas encore dans la version web : à faire dans le studio de l'app de bureau", "not in the web version yet: use the studio in the desktop app"],
      ["création d'un film : pas encore dans la version web : à faire dans le studio de l'app de bureau (ou importer un projet en zip)",
        "creating a film: not in the web version yet: use the studio in the desktop app (or import a project as a zip)"],
      ["import refusé : zip illisible (fin de répertoire absente)", "import refused: unreadable zip (end of central directory missing)"],
      ["ce zip n'est pas un projet Motion Studio (ni storyboard.json ni etude.json)", "this zip is not a Motion Studio project (no storyboard.json or etude.json)"],
      ["erreur 502", "error 502"],
      ["navigateur (OPFS)", "browser (OPFS)"],
      ["rendu sans progression depuis 30 s : boucle infinie ou calcul trop long dans une scène ; cadre retiré",
        "the render made no progress for 30 s: an endless loop or too much computing in a scene; frame removed"],
      ["rendu plus long que 5 min ; cadre retiré", "the render took longer than 5 min; frame removed"],
      ["le cadre de rendu a quitté sa page (navigation) ; rendu arrêté, cadre détruit", "the render frame left its page (navigation); render stopped, frame destroyed"],
      ["pas d'origine distincte pour le cadre de rendu : rendu refusé", "no separate origin for the render frame: render refused"],
      [(() => { try { lireDuree("7"); return ""; } catch (e) { return (e as Error).message; } })(), "duration \"7\": from 15 s to 2 min, or auto"],
    ];
    for (const [fr, en] of cas) expect(traduireMessage(fr, "en")).toBe(en);
  });

  test("lot W7 : Claude dans le studio web", () => {
    const cas: [string, string][] = [
      ["ce film est déjà en cours (génération)", "this film is already busy (generating)"],
      ["rien à annuler", "nothing to undo"],
      ["sauvegarde : « film/projet.json » contient une clé API Anthropic ; ce fichier n'est pas parti au service, retire la clé du projet",
        'backup: "film/projet.json" contains an Anthropic API key; this file was not sent to the service, remove the key from the project'],
      ["storyboard impossible après 3 essais : mot banni", "storyboard failed after 3 attempts: mot banni"],
      ["le projet « atelier-en » existe déjà : supprime-le d'abord", 'project "atelier-en" already exists: delete it first'],
      ["clé API Anthropic attendue (elle commence par « sk-ant- »)", 'an Anthropic API key is expected (it starts with "sk-ant-")'],
      ["requête vers le service refusée : elle porte une clé Anthropic (corps de la requête). La clé du client ne part jamais au service ; retire-la du texte.",
        "request to the service refused: it carries an Anthropic key (request body). Your key is never sent to the service; remove it from the text."],
    ];
    for (const [fr, en] of cas) expect(traduireMessage(fr, "en")).toBe(en);
  });

  test("défauts de mise en page, tels que le contrôle les écrit", () => {
    const d = [
      decrireDefaut(3, { regle: "chevauchement", texte: "Un titre", autre: "Une étiquette" } as never),
      decrireDefaut(3, { regle: "mot-coupe", mot: "anticonstitutionnellement", texte: "Un mot long" } as never),
      decrireDefaut(3, { regle: "sous-titres", texte: "Le prix", depassement: 12 } as never),
      decrireDefaut(3, { regle: "hors-cadre", texte: "Le prix", cote: "droite", depassement: 40 } as never),
      decrireDefaut(3, { regle: "coupe", texte: "Le prix", cote: "bas", depassement: 8 } as never),
    ];
    const en = d.map((m) => traduireMessage(m, "en"));
    expect(en[0]).toBe("scene 3: the text \"Un titre\" overlaps \"Une étiquette\", shorten one of them");
    expect(en[3]).toBe("scene 3: the text \"Le prix\" goes outside the frame on the right (40 px), shorten it");
    expect(en[4]).toBe("scene 3: the text \"Le prix\" is cut off at the bottom by its box (8 px), shorten it");
    // Hors des textes du film cités, plus rien de français.
    for (const m of en) expect(m.replace(/"[^"]*"/g, "")).not.toMatch(FRANCAIS);
  });

  test("ajustements de durée à l'enregistrement, problèmes du rendu", () => {
    const { ajustements } = ajusterDurees({ da: {}, format: "16:9", scenes: [{ type: "accroche", duree: 0.5, lignes: ["Un texte un peu long à lire"] }] } as never);
    expect(ajustements.length).toBe(1);
    expect(traduireMessage(ajustements[0], "en")).toMatch(/^scene 1 \(hook\): 0\.5 s raised to [\d.]+ s for reading$/);
    for (const p of controlerSon({ integre: -18, crete: 0.2 })) expect(traduireMessage(p, "en")).not.toMatch(FRANCAIS);
    expect(traduireMessage("son illisible", "en")).toBe("unreadable audio");
  });

  test("travaux en cours et lignes de progression courantes ; un journal inconnu reste en français", () => {
    for (const t of ["préparation", "voix off", "storyboard", "scène libre", "modification", "génération", "doublage", "référence", "bibliothèque",
      "rendu", "contrôle", "visite du site", "enregistrement de l'écran", "face caméra", "nouvelle marque"]) {
      expect(traduireTravail(t, "en")).not.toMatch(FRANCAIS);
    }
    expect(traduireLigneJournal("  rendu 75 %", "en")).toBe("  render 75 %");
    expect(traduireLigneJournal("étude de https://exemple.fr…", "en")).toBe("studying https://exemple.fr…");
    expect(traduireLigneJournal("une ligne que personne ne connaît", "en")).toBe("une ligne que personne ne connaît");
  });

  test("crédits de musique", () => {
    expect(traduireCredit("« Wallpaper » Kevin MacLeod (incompetech.com), licence CC BY 4.0", "en")).toBe("\"Wallpaper\" Kevin MacLeod (incompetech.com), licensed under CC BY 4.0");
    expect(traduireCredit(CREDIT_LYRIA, "en")).toBe("Music generated by Lyria (Google), via treg");
    expect(traduireCredit(CREDIT_LYRIA, "fr")).toBe(CREDIT_LYRIA);
  });
  test("étude d'un site par le service (lot W5)", () => {
    const cas: [string, string][] = [
      ["Le site exemple.fr bloque les robots (protection Cloudflare) : l'étude ne peut pas le lire. Pars d'un brief, puis ajoute tes captures et ton logo à la main. Aucun crédit débité (solde : 9).",
        "exemple.fr blocks robots (Cloudflare protection): the study can't read it. Start from a brief, then add your screenshots and logo by hand. No credits charged (balance: 9)."],
      ["Le site x.fr a répondu par une erreur 404 (page introuvable) : vérifie l'adresse ou réessaie plus tard.", "x.fr answered with error 404 (page not found): check the address or try again later."],
      ["Le site zzz.invalid est introuvable (nom de domaine inconnu) : vérifie l'adresse.", "zzz.invalid can't be found (unknown domain name): check the address."],
      ["Crédits insuffisants : 1 nécessaire, 0 restants.", "Not enough credits: 1 needed, 0 left."],
      ["L'étude d'une adresse de site se fait dans l'app de bureau MotionStudio (ou avec un service hébergé par toi, dans Réglages › Service). Ici, pars d'un brief.", "Studying a site address happens in the MotionStudio desktop app (or with a service you host yourself, under Settings › Service). Here, start from a brief."],
    ];
    for (const [fr, en] of cas) expect(traduireMessage(fr, "en")).toBe(en);
    expect(traduireTravail("étude", "en")).toBe("website study");
    expect(traduireMessage("modification impossible après 3 essais : le chiffre « 48 » n'apparaît pas dans le site ni dans le brief ; mot banni : « unique »", "en"))
      .toBe('edit failed after 3 attempts: the figure "48" is not on the website or in the brief; banned word: "unique"');
  });
  // Service auto-hébergé : ce qu'il répond quand une clé de fournisseur manque (textes de service/src, sans « bêta »).
  test("service non configuré : les sept messages du service, en anglais", () => {
    const cas: [string, string][] = [
      ["La musique générée n'est pas configurée sur ce service (clé Gemini absente).", "Generated music isn't configured on this service (Gemini key missing)."],
      ["Les images générées ne sont pas configurées sur ce service (clé Gemini absente).", "Generated images aren't configured on this service (Gemini key missing)."],
      ["Les plans vidéo générés ne sont pas configurés sur ce service (jeton Replicate absent).", "Generated video shots aren't configured on this service (Replicate token missing)."],
      ["Les voix ElevenLabs ne sont pas configurées sur ce service (clé ElevenLabs absente) : la voix gratuite reste disponible.", "ElevenLabs voices aren't configured on this service (ElevenLabs key missing): the free voice is still available."],
      ["Claude n'est pas configuré sur ce service (clé Anthropic absente) : utilise ta propre clé Anthropic (Réglages › Claude). Rien n'a été débité.", "Claude isn't configured on this service (Anthropic key missing): use your own Anthropic key (Settings › Claude). Nothing was charged."],
      ["Le paiement n'est pas configuré sur ce service.", "Payment isn't configured on this service."],
      ["Si cette adresse peut se connecter à ce service, un lien de connexion part dans un instant.", "If this address can sign in to this service, a sign-in link is on its way."],
    ];
    for (const [fr, en] of cas) expect(traduireMessage(fr, "en")).toBe(en);
  });
});
