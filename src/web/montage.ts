// Montage d'une prise face caméra dans la page (lot W6), sans ffmpeg : Mediabunny (WebCodecs). Les images des segments
// gardés sont décodées puis réencodées en H.264 avec leurs nouveaux temps ; le son, décodé par Web Audio, est coupé et
// fondu sur 15 ms aux raccords (monterPcm, comme les afade du Mac) puis encodé en AAC (Opus si le navigateur n'encode
// pas l'AAC). Images clés toutes les 0,5 s, comme les vidéos des scènes.
import {
  ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, Input, Mp4OutputFormat, Output, QUALITY_HIGH,
  VideoSampleSink, VideoSampleSource,
} from "mediabunny";
import type { Carte } from "../facecam/coupes";
import type { PriseDecodee } from "../facecam/facecam-projet";
import { monterPcm } from "../facecam/silences-pcm";
import { decoderAudio } from "./audio";

const FREQUENCE_MONTAGE = 48000;

export async function decoderPrise(prise: Blob, frequence = 16000): Promise<PriseDecodee> {
  const input = new Input({ source: new BlobSource(prise), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error("la prise ne contient pas de vidéo");
  const aAudio = !!(await input.getPrimaryAudioTrack());
  const duree = await input.computeDuration();
  const pcm = aAudio ? await decoderAudio(prise, frequence) : new Float32Array(0);
  return { duree, largeur: video.displayWidth, hauteur: video.displayHeight, aAudio, pcm, frequence };
}

export async function monterPriseWeb(prise: Blob, carte: Carte, aAudio: boolean): Promise<Blob> {
  const input = new Input({ source: new BlobSource(prise), formats: ALL_FORMATS });
  const piste = await input.getPrimaryVideoTrack();
  if (!piste) throw new Error("la prise ne contient pas de vidéo");
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const images = new VideoSampleSource({ codec: "avc", bitrate: QUALITY_HIGH, keyFrameInterval: 0.5 });
  output.addVideoTrack(images, { rotation: piste.rotation });
  let son: AudioSampleSource | null = null;
  if (aAudio) {
    const codec = (await canEncodeAudio("aac", { numberOfChannels: 1, sampleRate: FREQUENCE_MONTAGE })) ? "aac" : "opus";
    son = new AudioSampleSource({ codec, bitrate: 192_000 });
    output.addAudioTrack(son);
  }
  await output.start();
  const sink = new VideoSampleSink(piste);
  for (const s of carte.segments) {
    const { debut, fin } = s.source;
    for await (const image of sink.samples(debut, fin)) {
      const t = s.sortie + Math.max(0, image.timestamp - debut);
      image.setTimestamp(t);
      image.setDuration(Math.max(0.001, Math.min(image.duration, s.sortie + (fin - debut) - t)));
      await images.add(image);
      image.close();
    }
  }
  if (son) {
    const pcm = monterPcm(await decoderAudio(prise, FREQUENCE_MONTAGE), FREQUENCE_MONTAGE, carte);
    for (let i = 0; i < pcm.length; i += FREQUENCE_MONTAGE) {
      const morceau = pcm.subarray(i, Math.min(pcm.length, i + FREQUENCE_MONTAGE));
      const e = new AudioSample({ data: morceau, format: "f32-planar", numberOfChannels: 1, sampleRate: FREQUENCE_MONTAGE, timestamp: i / FREQUENCE_MONTAGE });
      await son.add(e);
      e.close();
    }
  }
  await output.finalize();
  if (!target.buffer) throw new Error("montage vide");
  return new Blob([target.buffer], { type: "video/mp4" });
}
