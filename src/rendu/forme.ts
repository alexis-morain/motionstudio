// Forme d'onde d'un fichier audio pour la timeline du studio : une crête (0 → 1) par case, lue par ffmpeg.
import { programme } from "../chemins";

export function cretes(echantillons: Float32Array, cases: number): number[] {
  const parCase = Math.max(1, Math.floor(echantillons.length / cases));
  return Array.from({ length: cases }, (_, k) => {
    let m = 0;
    for (let i = k * parCase; i < Math.min(echantillons.length, (k + 1) * parCase); i++) m = Math.max(m, Math.abs(echantillons[i]));
    return Number(Math.min(1, m).toFixed(3));
  });
}

export function formeDOnde(fichier: string, cases = 120): number[] {
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-i", fichier, "-ac", "1", "-ar", "4000", "-f", "f32le", "-"], { stdout: "pipe" });
  if (r.exitCode !== 0) return [];
  const b = r.stdout;
  return cretes(new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4)), cases);
}
