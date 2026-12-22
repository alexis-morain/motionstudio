// Contrôle d'un MP4 rendu, à partir de la sonde ffprobe. Remplace le `check` de HyperFrames
// pour les défauts mesurables ; le jugement visuel passe par les planches d'images.
export type Sonde = { images: number; largeur: number; hauteur: number; octets: number; dureeConteneur?: number; dureeVideo?: number };
export type Attendu = { images: number; largeur: number; hauteur: number };

const OCTETS_MINIMUM = 50_000;

export function controlerRendu(sonde: Sonde | null, attendu: Attendu): string[] {
  if (!sonde) return ["fichier absent ou illisible"];
  const problemes: string[] = [];
  if (sonde.images !== attendu.images) problemes.push(`${sonde.images} images au lieu de ${attendu.images}`);
  if (sonde.largeur !== attendu.largeur || sonde.hauteur !== attendu.hauteur) {
    problemes.push(`${sonde.largeur}x${sonde.hauteur} au lieu de ${attendu.largeur}x${attendu.hauteur}`);
  }
  if (sonde.octets < OCTETS_MINIMUM) problemes.push(`fichier de ${sonde.octets} octets, rendu suspect`);
  // Un conteneur plus long que sa vidéo (son qui déborde) laisse une image figée à la fin sur certains lecteurs (lot 5.2).
  if (sonde.dureeConteneur !== undefined && sonde.dureeVideo !== undefined && sonde.dureeConteneur > sonde.dureeVideo + 0.05) {
    problemes.push(`conteneur de ${sonde.dureeConteneur.toFixed(2)} s pour une vidéo de ${sonde.dureeVideo.toFixed(2)} s`);
  }
  return problemes;
}
