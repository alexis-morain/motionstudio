// Mise au niveau du son, sans ffmpeg : mesure de la sonie intégrée (UIT-R BS.1770-4, pondération K, blocs de 400 ms
// recouvrants, seuils absolu -70 LUFS et relatif -10 LU), gain vers la cible, puis limiteur hors ligne qui garantit
// qu'aucun échantillon ne dépasse le plafond. Code pur, sans DOM ni Node : il sert au rendu dans la page (app de
// bureau et version web, décision W-9) et se teste sous Bun. Remplace loudnorm + alimiter de src/rendu/son.ts.

export type Biquad = { b: number[]; a: number[] };

// Coefficients des deux étages de la pondération K pour une fréquence d'échantillonnage (formules de libebur128,
// transformation bilinéaire) : plateau haut d'environ +4 dB vers 1,7 kHz, puis passe-haut vers 38 Hz. À 48 kHz, elles
// redonnent la table de la norme.
export function coefficientsK(fs: number): { etage1: Biquad; etage2: Biquad } {
  const f1 = 1681.974450955533, G = 3.999843853973347, Q1 = 0.7071752369554196;
  const K1 = Math.tan((Math.PI * f1) / fs);
  const Vh = 10 ** (G / 20), Vb = Vh ** 0.4996667741545416;
  const a0 = 1 + K1 / Q1 + K1 * K1;
  const etage1 = {
    b: [(Vh + (Vb * K1) / Q1 + K1 * K1) / a0, (2 * (K1 * K1 - Vh)) / a0, (Vh - (Vb * K1) / Q1 + K1 * K1) / a0],
    a: [1, (2 * (K1 * K1 - 1)) / a0, (1 - K1 / Q1 + K1 * K1) / a0],
  };
  const f2 = 38.13547087602444, Q2 = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f2) / fs);
  const d = 1 + K2 / Q2 + K2 * K2;
  const etage2 = { b: [1, -2, 1], a: [1, (2 * (K2 * K2 - 1)) / d, (1 - K2 / Q2 + K2 * K2) / d] };
  return { etage1, etage2 };
}

function filtrer(x: Float32Array, f: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const [b0, b1, b2] = f.b, [, a1, a2] = f.a;
  for (let n = 0; n < x.length; n++) {
    const v = b0 * x[n] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[n]; y2 = y1; y1 = v; y[n] = v;
  }
  return y;
}

// Sonie intégrée en LUFS de canaux de même longueur (poids 1 pour chacun : mono, stéréo). -Infinity pour un silence.
export function sonieIntegree(canaux: Float32Array[], fs: number): number {
  const k = coefficientsK(fs);
  const pond = canaux.map((c) => {
    const y1 = filtrer(c, k.etage1);
    return filtrer(Float32Array.from(y1), k.etage2);
  });
  const longueur = Math.round(0.4 * fs), pas = Math.round(0.1 * fs);
  const total = canaux[0]?.length ?? 0;
  if (total < longueur) return -Infinity;
  // Somme cumulée des carrés : chaque bloc coûte O(1).
  const cumuls = pond.map((y) => {
    const c = new Float64Array(y.length + 1);
    for (let n = 0; n < y.length; n++) c[n + 1] = c[n] + y[n] * y[n];
    return c;
  });
  const blocs: number[] = [];
  for (let debut = 0; debut + longueur <= total; debut += pas) {
    let s = 0;
    for (const c of cumuls) s += (c[debut + longueur] - c[debut]) / longueur;
    blocs.push(s);
  }
  const lufs = (z: number) => -0.691 + 10 * Math.log10(z);
  const absolus = blocs.filter((z) => z > 0 && lufs(z) > -70);
  if (!absolus.length) return -Infinity;
  const seuilRelatif = lufs(absolus.reduce((a, b) => a + b, 0) / absolus.length) - 10;
  const retenus = absolus.filter((z) => lufs(z) > seuilRelatif);
  return lufs(retenus.reduce((a, b) => a + b, 0) / retenus.length);
}

export function crete(canaux: Float32Array[]): number {
  let m = 0;
  for (const c of canaux) for (let n = 0; n < c.length; n++) { const v = Math.abs(c[n]); if (v > m) m = v; }
  return m;
}

export const gainVers = (mesure: number, cible: number) => (Number.isFinite(mesure) ? 10 ** ((cible - mesure) / 20) : 1);

// Limiteur hors ligne : gain par échantillon tel que |x·g| ≤ plafond partout. Le gain nécessaire est prolongé vers
// l'avant (attaque, 5 ms, rampe linéaire avant le pic) et relâché lentement après (50 ms) ; les deux passes ne font que
// prendre des minimums, la garantie de plafond tient donc.
export function courbeLimiteur(canaux: Float32Array[], fs: number, plafond: number, o: { attaqueMs?: number; relacheMs?: number } = {}): Float32Array {
  const n = canaux[0]?.length ?? 0;
  const g = new Float32Array(n).fill(1);
  for (const c of canaux) for (let i = 0; i < n; i++) { const v = Math.abs(c[i]); if (v > plafond) g[i] = Math.min(g[i], plafond / v); }
  const relache = 1 - Math.exp(-1 / (((o.relacheMs ?? 50) / 1000) * fs));
  for (let i = 1; i < n; i++) { const suite = g[i - 1] + (1 - g[i - 1]) * relache; if (suite < g[i]) g[i] = suite; }
  const pas = 1 / Math.max(1, Math.round(((o.attaqueMs ?? 5) / 1000) * fs));
  for (let i = n - 2; i >= 0; i--) { const avant = g[i + 1] + pas; if (avant < g[i]) g[i] = avant; }
  return g;
}

export type Niveau = { canaux: Float32Array[]; avant: number; gain: number; creteAvant: number };

// Gain vers la cible puis limiteur au plafond. Rend des copies ; les entrées ne bougent pas.
export function mettreAuNiveau(canaux: Float32Array[], fs: number, o: { cible?: number; plafondDb?: number } = {}): Niveau {
  const cible = o.cible ?? -15, plafond = 10 ** ((o.plafondDb ?? -4) / 20);
  const avant = sonieIntegree(canaux, fs);
  const gain = gainVers(avant, cible);
  const amplifies = canaux.map((c) => Float32Array.from(c, (v) => v * gain));
  const g = courbeLimiteur(amplifies, fs, plafond);
  for (const c of amplifies) for (let i = 0; i < c.length; i++) c[i] *= g[i];
  return { canaux: amplifies, avant, gain, creteAvant: crete(canaux) };
}
