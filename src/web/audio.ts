// Audio dans le navigateur (lot W6) : décodage par Web Audio (MP3, WAV, AAC d'un MP4 ou d'un MOV), rééchantillonné et
// ramené en mono, puis écrit en WAV. Les voix synthétisées sont rangées comme celles du Mac (WAV 48 kHz mono).
import { dureeWav, encoderWav } from "../son/wav";

/** Décode un fichier audio (ou la piste son d'une vidéo) : un canal à `frequence` Hz, moyenne des canaux d'origine. */
export async function decoderAudio(fichier: Blob, frequence = 48000): Promise<Float32Array> {
  const octets = await fichier.arrayBuffer();
  // Un OfflineAudioContext décode au taux du contexte : le rééchantillonnage est fait par le navigateur.
  const tampon = await new OfflineAudioContext(1, 1, frequence).decodeAudioData(octets);
  const n = tampon.length;
  if (tampon.numberOfChannels === 1) return tampon.getChannelData(0).slice();
  const mono = new Float32Array(n);
  for (let c = 0; c < tampon.numberOfChannels; c++) {
    const d = tampon.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / tampon.numberOfChannels;
  }
  return mono;
}

export async function versWav(fichier: Blob, frequence = 48000): Promise<{ wav: Blob; duree: number }> {
  const w = encoderWav(await decoderAudio(fichier, frequence), frequence);
  return { wav: new Blob([w as BlobPart], { type: "audio/wav" }), duree: dureeWav(w) ?? 0 };
}

/**
 * Musique générée coupée à `duree` s avec un fondu de sortie linéaire de `fondu` s (lot 0.5) : le pendant de `couper`
 * (src/musique/generer.ts, ffmpeg afade) dans la page. Mono 48 kHz, comme les voix.
 */
export async function couperAudio(fichier: Blob, duree: number, fondu: number, frequence = 48000): Promise<Blob> {
  const x = await decoderAudio(fichier, frequence);
  const n = Math.min(x.length, Math.round(duree * frequence));
  const sortie = x.slice(0, n);
  const f = Math.min(n, Math.round(fondu * frequence));
  for (let i = 0; i < f; i++) sortie[n - f + i] *= 1 - (i + 1) / f;
  return new Blob([encoderWav(sortie, frequence) as BlobPart], { type: "audio/wav" });
}
