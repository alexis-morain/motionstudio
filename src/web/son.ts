// Mise au niveau du son d'un MP4 dans la page (lot W1), à la place de loudnorm + alimiter (src/rendu/son.ts) :
// décodage de la piste audio par Mediabunny, gain vers -15 LUFS et limiteur (src/son/niveau.ts), puis seconde passe
// qui ne réencode que l'audio ; l'image est recopiée telle quelle. Navigateur seulement (WebCodecs).
import { ALL_FORMATS, AudioSample, AudioSampleSink, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from "mediabunny";
import { mettreAuNiveau, sonieIntegree } from "../son/niveau";

export type BilanSon = { avant: number; apres: number; gain: number; creteAvant: number };

// Plafond d'échantillon à -5 dBFS : l'encodage AAC fait remonter la crête vraie (1 dB dans Chrome, 2,5 dB dans
// Safari, essai du 8/12), la cible est -3.
export async function mettreAuNiveauMp4(entree: Blob, o: { cible?: number; plafondDb?: number } = {}): Promise<{ sortie: Blob; bilan: BilanSon } | null> {
  const lecture = new Input({ source: new BlobSource(entree), formats: ALL_FORMATS });
  const piste = await lecture.getPrimaryAudioTrack();
  if (!piste) return null;
  const fs = piste.sampleRate, nc = piste.numberOfChannels;
  // Le son s'arrête avec la vidéo : sinon le conteneur déborde (contrôle du lot 5.2, 0,05 s au plus ; vu à 0,052 s).
  const finVideo = await (await lecture.getPrimaryVideoTrack())?.computeDuration() ?? Infinity;

  // Première passe : tout le son en mémoire, canal par canal (30 s de stéréo à 48 kHz : 11 Mo).
  const morceaux: { debut: number; canaux: Float32Array[] }[] = [];
  let total = 0;
  for await (const s of new AudioSampleSink(piste).samples()) {
    const canaux = Array.from({ length: nc }, (_, c) => {
      const t = new Float32Array(s.numberOfFrames);
      s.copyTo(t, { planeIndex: Math.min(c, s.numberOfChannels - 1), format: "f32-planar" });
      return t;
    });
    const debut = Math.round(s.timestamp * fs);
    morceaux.push({ debut, canaux });
    total = Math.max(total, debut + s.numberOfFrames);
    s.close();
  }
  const canaux = Array.from({ length: nc }, () => new Float32Array(total));
  for (const m of morceaux) m.canaux.forEach((t, c) => canaux[c].set(t.subarray(0, Math.max(0, Math.min(t.length, total - m.debut))), Math.max(0, m.debut)));
  const niveau = mettreAuNiveau(canaux, fs, { cible: o.cible ?? -15, plafondDb: o.plafondDb ?? -5 });

  // Seconde passe : chaque échantillon décodé est remplacé par sa version mise au niveau, au même instant.
  const sortie = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input: new Input({ source: new BlobSource(entree), formats: ALL_FORMATS }),
    output: sortie,
    showWarnings: false,
    audio: {
      forceTranscode: true,
      codec: "aac",
      bitrate: 192_000,
      process: (s) => {
        const debut = Math.max(0, Math.round(s.timestamp * fs));
        const n = Math.min(s.numberOfFrames, Math.round((finVideo - s.timestamp) * fs));
        if (n <= 0) { s.close(); return null; }
        const donnees = new Float32Array(n * nc);
        for (let c = 0; c < nc; c++) donnees.set(niveau.canaux[c].subarray(debut, debut + n), c * n);
        const r = new AudioSample({ data: donnees, format: "f32-planar", numberOfChannels: nc, sampleRate: fs, timestamp: s.timestamp });
        s.close();
        return r;
      },
    },
  });
  if (!conversion.isValid) throw new Error(`mise au niveau du son impossible : ${conversion.discardedTracks.map((d) => d.reason).join(", ")}`);
  await conversion.execute();
  const octets = (sortie.target as BufferTarget).buffer!;
  return {
    sortie: new Blob([octets], { type: "video/mp4" }),
    bilan: { avant: niveau.avant, apres: sonieIntegree(niveau.canaux, fs), gain: niveau.gain, creteAvant: niveau.creteAvant },
  };
}
