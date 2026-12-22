// Médias générés du studio web (lot 0.5) : images et plans d'une scène, musique originale du film, toujours par le
// service MotionStudio (crédits ; le navigateur n'a ni treg ni clé de fournisseur). Le service est celui de la
// connexion (même réglage que la sauvegarde et les voix : adresse et session).
import { clientMediasService } from "../../src/fournisseurs/client-service";
import { genererPourSceneProjet } from "../../src/medias/medias-projet";
import { musiqueAFaireProjet, poserMusiqueProjet } from "../../src/musique/musique-projet";
import { stockageOpfs } from "../../src/stockage/opfs";
import { couperAudio, decoderAudio } from "../../src/web/audio";
import { lireReglageSauvegarde, programmerSauvegarde } from "./web";

export const HUMEUR_PAR_DEFAUT = "sobre, rythmée, moderne"; // celle de `ms rendre --musique generee`

function client() {
  const c = lireReglageSauvegarde();
  if (!c) throw new Error("Les images, plans et musiques générés demandent un service hébergé par toi : règle-le dans Réglages › Service.");
  return clientMediasService({ url: c.service, jeton: c.session });
}

const signaler = (p: { etape: string; progression: number } | null) => dispatchEvent(new CustomEvent("ms-voix", { detail: p }));

/** Candidats d'une scène image (3 images) ou vidéo (un plan), `position` à partir de 1 comme l'API du studio. */
export async function genererWeb(nom: string, position: number, type: "image" | "plan", intention = "") {
  signaler({ etape: type === "image" ? "images générées" : "plan généré", progression: 0 });
  try {
    const { convertirPourScene } = await import("../../src/web/convertir-video");
    const r = await genererPourSceneProjet(stockageOpfs(), nom, position - 1, type, {
      client: client(), intention, reencoder: async (brut) => (await convertirPourScene(brut)).mp4,
    });
    programmerSauvegarde(nom, 0);
    return r;
  } finally {
    signaler(null);
  }
}

/** Crédits que coûtera la musique originale du film (0 si le morceau est déjà fait). */
export const creditsMusiqueWeb = (nom: string) => musiqueAFaireProjet(stockageOpfs(), nom, { humeur: HUMEUR_PAR_DEFAUT });

/** Musique originale posée dans le projet (voix faites d'abord), coupes recalées sur ses temps forts. */
export async function poserMusiqueWeb(nom: string) {
  signaler({ etape: "musique originale", progression: 0 });
  try {
    const r = await poserMusiqueProjet(stockageOpfs(), nom, { humeur: HUMEUR_PAR_DEFAUT }, {
      client: client(), couper: couperAudio, pcm: (audio, hz) => decoderAudio(audio, hz),
    });
    programmerSauvegarde(nom, 0);
    return r;
  } finally {
    signaler(null);
  }
}
