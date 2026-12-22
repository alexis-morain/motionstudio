// Volume de la musique : fondu d'entrée de 0,5 s, fondu de sortie de 1,2 s sur la fin du film,
// et baissée à 30 % pendant la voix off (rampe de 0,25 s), pour que la voix passe devant.
export type Intervalle = { debut: number; fin: number };

export function volumeMusique(image: number, total: number, fps: number, voix: Intervalle[] = []): number {
  const entree = Math.min(1, image / (0.5 * fps));
  const sortie = Math.min(1, Math.max(0, (total - 1 - image) / (1.2 * fps)));
  const rampe = 0.25 * fps;
  let present = 0;
  for (const v of voix) {
    const dedans = Math.min(1, Math.max(0, (image - (v.debut - rampe)) / rampe), Math.max(0, (v.fin + rampe - image) / rampe));
    present = Math.max(present, dedans);
  }
  const baisse = 1 - 0.7 * present;
  return Math.max(0, Math.min(entree, sortie)) * baisse;
}
