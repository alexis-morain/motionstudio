// Contrôle et mise au niveau du son (video-da : -14 à -16 LUFS intégrés, crête vraie sous -1 dBTP).
import { programme } from "../chemins";
export type Mesure = { integre: number; crete: number };

export function controlerSon(m: Mesure): string[] {
  const p: string[] = [];
  if (m.integre < -16 || m.integre > -14) p.push(`${m.integre} LUFS intégrés, hors de -16 à -14`);
  if (m.crete > -1) p.push(`crête à ${m.crete} dBTP, au-dessus de -1`);
  return p;
}

export function lireEbur128(sortie: string): Mesure | null {
  const i = sortie.match(/I:\s+(-?[\d.]+) LUFS/g)?.at(-1)?.match(/(-?[\d.]+)/);
  const c = sortie.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.at(-1)?.match(/(-?[\d.]+)/);
  if (!i || !c) return null;
  return { integre: Number(i[1]), crete: Number(c[1]) };
}

export function mesurer(fichier: string): Mesure | null {
  const r = Bun.spawnSync([programme("ffmpeg"), "-nostats", "-i", fichier, "-af", "ebur128=peak=true", "-f", "null", "-"], { stderr: "pipe" });
  return lireEbur128(r.stderr.toString());
}

// Mesures de la première passe de loudnorm, reprises par la seconde.
type MesuresLoudnorm = { input_i: string; input_tp: string; input_lra: string; input_thresh: string; target_offset: string };

// -15 LUFS, crête vraie -2 dBTP. En mode linéaire, loudnorm abandonne sa limite de crête quand il ne peut pas tenir
// les deux (mesuré : -0,7 dBTP pour -2 visé), et l'encodage AAC la fait remonter : un limiteur d'échantillons suit la
// seconde passe (alimiter 0,7, soit -3,1 dBFS, avant le rééchantillonnage à 48 kHz et l'AAC). Crête vraie mesurée
// ensuite (8/12, ref-phase2, 4, 5) : -2,5 à -3,2 dBTP, crête d'échantillon -2,7 à -3,2 dBFS ; ce n'est donc pas un
// plafond garanti à -3. Le contrôle exige -1.
export function filtreLoudnorm(m?: MesuresLoudnorm): string {
  const base = "loudnorm=I=-15:TP=-2:LRA=11";
  return m ? `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,alimiter=limit=0.7:level=false:attack=1:release=50` : base;
}

// Met le mix à -15 LUFS, crête -2 dBTP (loudnorm en deux passes), sans toucher à l'image.
export function normaliser(fichier: string, sortie: string): boolean {
  const passe1 = Bun.spawnSync([programme("ffmpeg"), "-nostats", "-i", fichier, "-af", `${filtreLoudnorm()}:print_format=json`, "-f", "null", "-"], { stderr: "pipe" });
  const json = passe1.stderr.toString().match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0];
  if (!json) return false;
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", fichier, "-c:v", "copy", "-af", filtreLoudnorm(JSON.parse(json)), "-ar", "48000", "-c:a", "aac", "-b:a", "192k", sortie]);
  return r.exitCode === 0;
}
