// Lot W8 : tous les messages du film de référence par lien (service, studio web) existent en anglais.
import { describe, expect, test } from "bun:test";
import { traduireMessage } from "../src/i18n/moteur";
import { messageEchec, type ClasseEchec } from "../src/reference/echecs";
import { SANS_SERVICE_REFERENCE } from "../src/web/reference-web";

const FRANCAIS = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|et|est|pour|avec|sans|dans|sur|au|aux|ou|un|ce|cette|pas|déjà)\b/i;
const CLASSES: ClasseEchec[] = ["bloque", "prive", "trop-long", "introuvable", "autre"];

describe("messages du film de référence en anglais", () => {
  for (const c of CLASSES) {
    test(`échec « ${c} », avec ou sans la mention du remboursement`, () => {
      const m = messageEchec(c, "vimeo.com");
      for (const texte of [m, `${m} Aucun crédit débité (solde : 5).`]) {
        const en = traduireMessage(texte, "en");
        expect(en).not.toBe(texte);
        expect(en).toContain("vimeo.com");
        expect(en).not.toMatch(FRANCAIS);
      }
    });
  }

  const messages = [
    SANS_SERVICE_REFERENCE,
    "Cette vidéo ne se lit pas dans le navigateur : importe-la en MP4 (H.264).",
    "La vidéo de référence dépasse 3 minutes : coupe-la, ou importe un extrait.",
    "La vidéo de référence dépasse 150 Mo : coupe-la, ou importe un extrait.",
    "Le téléchargement depuis vimeo.com a dépassé 200 s : réessayez, ou importez le fichier de la vidéo.",
    "Le service de téléchargement des vidéos n'a pas répondu (le conteneur n'a pas répondu en 40 s) : réessayez dans un instant, ou importez le fichier de la vidéo.",
    "Trop de téléchargements de vidéos de référence (10 par heure) : réessayez dans une heure.",
    "Le film de référence par lien n'est pas branché sur ce service (stockage absent).",
    "ce téléchargement est déjà en cours",
    "vidéo de référence introuvable : relance le téléchargement",
    "téléchargement refusé par le service (erreur 502)",
    "réponse du service illisible (référence)",
    "Le téléchargement est arrivé après l'expiration de l'appel. Aucun crédit n'a été débité ; relancez-le.",
    "la fiche de la référence n'a pas pu être écrite (rien)",
  ];
  for (const m of messages) test(m.slice(0, 60), () => {
    const en = traduireMessage(m, "en");
    expect(en).not.toBe(m);
    expect(en).not.toMatch(FRANCAIS);
  });
});
