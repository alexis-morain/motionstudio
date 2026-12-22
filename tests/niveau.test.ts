import { describe, expect, test } from "bun:test";
import { coefficientsK, courbeLimiteur, gainVers, mettreAuNiveau, sonieIntegree, crete } from "../src/son/niveau";

const sinus = (freq: number, amplitude: number, secondes: number, fs = 48000) =>
  Float32Array.from({ length: Math.round(secondes * fs) }, (_, n) => amplitude * Math.sin((2 * Math.PI * freq * n) / fs));
const db = (x: number) => 20 * Math.log10(x);

describe("mesure de la sonie (UIT-R BS.1770)", () => {
  test("les filtres de pondération K à 48 kHz sont ceux de la norme", () => {
    const k = coefficientsK(48000);
    const proche = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 4));
    proche(k.etage1.b, [1.53512485958697, -2.69169618940638, 1.19839281085285]);
    proche(k.etage1.a, [1, -1.69065929318241, 0.73248077421585]);
    proche(k.etage2.b, [1, -2, 1]);
    proche(k.etage2.a, [1, -1.99004745483398, 0.99007225036621]);
  });

  test("un sinus de 997 Hz à 0 dBFS sur un canal donne -3,01 LUFS", () => {
    expect(sonieIntegree([sinus(997, 1, 5)], 48000)).toBeCloseTo(-3.01, 1);
  });

  test("le même sinus sur deux canaux à -20 dBFS donne -20 LUFS", () => {
    const s = sinus(997, 10 ** (-20 / 20), 5);
    expect(sonieIntegree([s, s], 48000)).toBeCloseTo(-20, 1);
  });

  test("le silence est écarté par le seuil absolu", () => {
    const s = sinus(997, 10 ** (-20 / 20), 5);
    const avecSilence = new Float32Array(s.length * 2);
    avecSilence.set(s, 0);
    // Les blocs qui chevauchent la fin du son passent le seuil relatif : léger écart voulu par la norme.
    expect(Math.abs(sonieIntegree([avecSilence, avecSilence], 48000) + 20)).toBeLessThan(0.2);
  });

  test("un silence complet n'a pas de sonie", () => {
    expect(sonieIntegree([new Float32Array(48000)], 48000)).toBe(-Infinity);
  });

  test("fonctionne aussi à 44,1 kHz", () => {
    const s = sinus(997, 10 ** (-20 / 20), 5, 44100);
    expect(sonieIntegree([s, s], 44100)).toBeCloseTo(-20, 1);
  });
});

describe("mise au niveau", () => {
  test("gain pour passer de -12,8 à -15 LUFS", () => {
    expect(gainVers(-12.8, -15)).toBeCloseTo(10 ** (-2.2 / 20), 6);
    expect(gainVers(-Infinity, -15)).toBe(1);
  });

  test("le limiteur ne laisse aucun échantillon au-dessus du plafond et ne touche pas ce qui est dessous", () => {
    const fs = 48000;
    const s = sinus(440, 0.3, 1, fs);
    s[24000] = 1; // pic isolé
    const g = courbeLimiteur([s], fs, 10 ** (-4 / 20));
    for (let n = 0; n < s.length; n++) expect(Math.abs(s[n] * g[n])).toBeLessThanOrEqual(10 ** (-4 / 20) + 1e-6);
    expect(g[0]).toBe(1);
    expect(g[12000]).toBe(1);
    expect(g[24000]).toBeLessThan(0.7);
  });

  test("mettreAuNiveau : sonie visée tenue, crête sous le plafond", () => {
    const fs = 48000;
    const a = sinus(220, 0.9, 6, fs), b = sinus(330, 0.9, 6, fs);
    const r = mettreAuNiveau([a, b], fs, { cible: -15, plafondDb: -4 });
    expect(db(crete(r.canaux))).toBeLessThanOrEqual(-4 + 1e-4);
    expect(sonieIntegree(r.canaux, fs)).toBeGreaterThan(-15.6);
    expect(sonieIntegree(r.canaux, fs)).toBeLessThan(-14.4);
    expect(r.avant).toBeGreaterThan(-6);
  });

  test("un mix trop faible est remonté", () => {
    const fs = 48000;
    const a = sinus(997, 0.02, 6, fs);
    const r = mettreAuNiveau([a, a], fs, { cible: -15, plafondDb: -4 });
    expect(sonieIntegree(r.canaux, fs)).toBeCloseTo(-15, 0);
  });
});

describe("mesure comparée à ffmpeg (ebur128)", () => {
  test("bruit rose modulé : même sonie qu'ebur128 à 0,1 LU près", () => {
    const filtre = "anoisesrc=color=pink:amplitude=0.3:duration=8:sample_rate=48000:seed=7,volume='0.3+0.7*abs(sin(2*PI*0.7*t))':eval=frame,aformat=channel_layouts=stereo";
    const brut = Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", filtre, "-f", "f32le", "-ac", "2", "-ar", "48000", "-"]).stdout;
    const tout = new Float32Array(brut.buffer, brut.byteOffset, brut.byteLength / 4);
    const g = Float32Array.from({ length: tout.length / 2 }, (_, i) => tout[2 * i]);
    const d = Float32Array.from({ length: tout.length / 2 }, (_, i) => tout[2 * i + 1]);
    const ref = Bun.spawnSync(["ffmpeg", "-hide_banner", "-nostats", "-f", "lavfi", "-i", filtre, "-af", "ebur128", "-f", "null", "-"]).stderr.toString();
    const i = Number(ref.match(/I:\s+(-?[\d.]+) LUFS/g)!.at(-1)!.match(/-?[\d.]+/)![0]);
    expect(Math.abs(sonieIntegree([g, d], 48000) - i)).toBeLessThan(0.1);
  });
});
