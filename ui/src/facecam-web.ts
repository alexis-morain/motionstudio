// Prise face caméra du studio web (lot W6), faite dans la page : décodage (Mediabunny, Web Audio), silences,
// transcription (whisper WebGPU, Workers AI en repli), montage sans ffmpeg (Mediabunny), scène posée avant la fin.
import { poserFacecamProjet } from "../../src/facecam/facecam-projet";
import { stockageOpfs } from "../../src/stockage/opfs";
import { decoderPrise, monterPriseWeb } from "../../src/web/montage";
import { oreilleWeb } from "./voix-web";
import { programmerSauvegarde } from "./web";

export async function poserFacecamWeb(nom: string, prise: File) {
  const r = await poserFacecamProjet(stockageOpfs(), nom, prise, {
    decoder: (b) => decoderPrise(b, 16000), ecouteur: oreilleWeb(), monter: monterPriseWeb,
    progres: (etape) => dispatchEvent(new CustomEvent("ms-voix", { detail: { etape, progression: 0 } })),
  });
  dispatchEvent(new CustomEvent("ms-voix", { detail: null }));
  programmerSauvegarde(nom, 0);
  return r;
}
