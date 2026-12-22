// Silences et coupe du son d'une prise, sans ffmpeg (lot W6, studio web). Pur.
//   detecterSilencesPcm : même règle que `ffmpeg -af silencedetect=noise=-35dB:d=0.35` (src/facecam/import.ts) : un
//                         échantillon est silencieux sous le seuil d'amplitude ; une suite silencieuse d'au moins
//                         `dureeMin` est un silence ; un silence ouvert à la fin va jusqu'à la fin de la prise.
//   monterPcm           : les segments gardés de la carte mis bout à bout, fondus de 15 ms aux raccords (comme les
//                         afade de commandeMontage), pour le montage dans la page.
import type { Carte, Intervalle } from "./coupes";

const arrondir = (x: number) => Math.round(x * 1e6) / 1e6;

export function detecterSilencesPcm(pcm: Float32Array, frequence: number, seuilDb = -35, dureeMin = 0.35): Intervalle[] {
  const seuil = 10 ** (seuilDb / 20);
  const min = Math.round(dureeMin * frequence);
  const res: Intervalle[] = [];
  let debut = -1;
  for (let i = 0; i < pcm.length; i++) {
    if (Math.abs(pcm[i]) < seuil) { if (debut < 0) debut = i; continue; }
    if (debut >= 0 && i - debut >= min) res.push({ debut: arrondir(debut / frequence), fin: arrondir(i / frequence) });
    debut = -1;
  }
  if (debut >= 0 && pcm.length - debut >= min) res.push({ debut: arrondir(debut / frequence), fin: arrondir(pcm.length / frequence) });
  return res;
}

export function monterPcm(pcm: Float32Array, frequence: number, carte: Carte): Float32Array {
  const morceaux = carte.segments.map((s) => {
    const a = Math.max(0, Math.round(s.source.debut * frequence));
    const b = Math.min(pcm.length, Math.round(s.source.fin * frequence));
    const m = pcm.slice(a, Math.max(a, b));
    const f = Math.min(Math.round(carte.fondu * frequence), Math.floor(m.length / 2));
    for (let i = 0; i < f; i++) {
      const g = i / f;
      m[i] *= g;
      m[m.length - 1 - i] *= g;
    }
    return m;
  });
  const sortie = new Float32Array(morceaux.reduce((n, m) => n + m.length, 0));
  let o = 0;
  for (const m of morceaux) { sortie.set(m, o); o += m.length; }
  return sortie;
}
