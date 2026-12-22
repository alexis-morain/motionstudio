// Vidéo pour la scène « vidéo » (lot W6), sans ffmpeg : Mediabunny (WebCodecs) réencode l'enregistrement de la page
// (WebM de MediaRecorder, débit d'images variable) ou une vidéo importée en MP4 H.264, 30 images par seconde
// constantes, une image clé toutes les 0,5 s (15 images, comme `-g 15` du Mac : le lecteur et le rendu se déplacent
// vite dans la vidéo), sans son, dimensions paires.
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";

export const IMAGES_PAR_SECONDE = 30;
export const INTERVALLE_IMAGES_CLES = 0.5;
export const LARGEUR_MAX = 1920;

export type VideoConvertie = { mp4: Blob; largeur: number; hauteur: number; duree: number };

const pair = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

export async function convertirPourScene(source: Blob, o: { progres?: (p: number) => void; debut?: number; fin?: number } = {}): Promise<VideoConvertie> {
  const input = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
  const piste = await input.getPrimaryVideoTrack();
  if (!piste) throw new Error("ce fichier ne contient pas de vidéo");
  const l0 = piste.displayWidth;
  const h0 = piste.displayHeight;
  const k = Math.min(1, LARGEUR_MAX / l0);
  const largeur = pair(l0 * k);
  const hauteur = pair(h0 * k);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const conversion = await Conversion.init({
    input, output,
    video: { codec: "avc", width: largeur, height: hauteur, fit: "fill", frameRate: IMAGES_PAR_SECONDE, keyFrameInterval: INTERVALLE_IMAGES_CLES, quality: QUALITY_HIGH, forceTranscode: true },
    audio: { discard: true },
    ...(o.debut !== undefined || o.fin !== undefined ? { trim: { start: o.debut ?? 0, ...(o.fin !== undefined ? { end: o.fin } : {}) } } : {}),
  });
  if (!conversion.isValid) throw new Error(`conversion impossible : ${conversion.discardedTracks.map((d) => d.reason).join(", ") || "format non pris en charge"}`);
  if (o.progres) conversion.onProgress = (p) => o.progres!(p);
  await conversion.execute();
  const octets = target.buffer;
  if (!octets) throw new Error("conversion vide");
  const mp4 = new Blob([octets], { type: "video/mp4" });
  const duree = await new Input({ source: new BlobSource(mp4), formats: ALL_FORMATS }).computeDuration();
  return { mp4, largeur, hauteur, duree };
}
