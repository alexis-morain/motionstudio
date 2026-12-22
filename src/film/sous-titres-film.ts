// Sous-titres du film entier en SRT et VTT (lot 2.4, pour 5.2) : chaque voix part 0,25 s après le début de sa scène.
// Pur (lot W6) : écrit par le rendu serveur sur le disque et par le studio web dans OPFS.
import { dimensions, FPS, TRANSITION_IMAGES, type Film } from "./schema";
import { decalerCartons, lignesDeSousTitres, parametresSousTitres, versSrt, versVtt, type Carton } from "./sous-titres-texte";
import { cadreDe } from "../scenes/commun";

export function sousTitresDuFilm(f: Film): Carton[] {
  const { caracteresMax } = parametresSousTitres(cadreDe(dimensions(f.format).largeur, dimensions(f.format).hauteur).forme, dimensions(f.format).hauteur);
  const cartons: Carton[] = [];
  let debut = 0;
  for (const s of f.scenes) {
    if (s.voix?.mots?.length) cartons.push(...decalerCartons(lignesDeSousTitres(s.voix.mots, { caracteresMax }), debut / FPS + 0.25));
    if (s.type === "facecam" && s.mots.length) cartons.push(...decalerCartons(lignesDeSousTitres(s.mots, { caracteresMax }), debut / FPS));
    debut += Math.round(s.duree * FPS) - TRANSITION_IMAGES;
  }
  return cartons;
}

/** Contenu de film.srt et film.vtt, ou null quand le film n'a aucun mot daté. */
export function fichiersSousTitres(f: Film): { srt: string; vtt: string } | null {
  const c = sousTitresDuFilm(f);
  return c.length ? { srt: versSrt(c), vtt: versVtt(c) } : null;
}
