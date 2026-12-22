// WAV PCM 16 bits, mono : écriture et lecture de la durée (lot W6). Pur : les voix synthétisées dans le navigateur sont
// rangées comme celles du Mac (voix/<clé>.wav, 48 kHz mono), et leur durée se lit sans décodeur.

export function encoderWav(echantillons: Float32Array, frequence: number): Uint8Array {
  const n = echantillons.length;
  const sortie = new Uint8Array(44 + n * 2);
  const v = new DataView(sortie.buffer);
  const texte = (o: number, t: string) => { for (let i = 0; i < t.length; i++) sortie[o + i] = t.charCodeAt(i); };
  texte(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); texte(8, "WAVE");
  texte(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, frequence, true); v.setUint32(28, frequence * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  texte(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const x = Math.max(-1, Math.min(1, echantillons[i]));
    v.setInt16(44 + i * 2, Math.round(x < 0 ? x * 0x8000 : x * 0x7fff), true);
  }
  return sortie;
}

/** Durée d'un WAV PCM (secondes, au centième comme ffprobe dans voix.ts), ou null si ce n'en est pas un. */
export function dureeWav(octets: Uint8Array): number | null {
  if (octets.length < 12) return null;
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const lire = (o: number) => String.fromCharCode(...octets.subarray(o, o + 4));
  if (lire(0) !== "RIFF" || lire(8) !== "WAVE") return null;
  let o = 12;
  let debit = 0;
  while (o + 8 <= octets.length) {
    const id = lire(o);
    const taille = v.getUint32(o + 4, true);
    if (id === "fmt ") debit = v.getUint32(o + 16, true);
    if (id === "data" && debit) return Math.round((Math.min(taille, octets.length - o - 8) / debit) * 100) / 100;
    o += 8 + taille + (taille % 2);
  }
  return null;
}
