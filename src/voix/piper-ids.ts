// Phonèmes → identifiants du modèle Piper, d'après la table du modèle lui-même (`phoneme_id_map` de son .onnx.json).
// piper-tts-web 1.0.5 utilisait la table fixe du phonétiseur, fausse pour les modèles à table plus courte (« low »).
// Règle de Piper : début « ^ » et un blanc « _ », puis chaque phonème suivi d'un blanc, puis « $ ». Pur.
export type TablePhonemes = Record<string, number[]>;

export function idsDepuisPhonemes(phonemes: string[], table: TablePhonemes): number[] {
  const debut = table["^"] ?? [];
  const blanc = table["_"] ?? [];
  const fin = table["$"] ?? [];
  const ids: number[] = [...debut, ...blanc];
  for (const p of phonemes) {
    const id = table[p];
    if (!id) continue; // phonème que ce modèle ne connaît pas : sauté, comme Piper
    ids.push(...id, ...blanc);
  }
  ids.push(...fin);
  return ids;
}
