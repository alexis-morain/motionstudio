// Calculs de la timeline du studio (lot 3.2), sans React : où chaque scène commence et finit (les transitions se
// chevauchent), où tombent les coupes, et les bornes de la poignée de durée.
import { DUREE_MIN, FPS, TRANSITION_IMAGES, type Film, type Scene } from "./schema";
import { transitionsDuFilm } from "./raccord";

export function placerScenes(f: Pick<Film, "scenes">, fps = FPS): { debut: number; fin: number }[] {
  let images = 0;
  return f.scenes.map((s) => {
    const n = Math.round(s.duree * fps);
    const r = { debut: images / fps, fin: (images + n) / fps };
    images += n - TRANSITION_IMAGES;
    return r;
  });
}

// Coupe d'une transition : au milieu de son chevauchement.
export function coupesDuFilm(f: Pick<Film, "scenes">, fps = FPS) {
  const places = placerScenes(f, fps);
  const transitions = transitionsDuFilm(f);
  return places.slice(1).map((p, k) => ({ t: p.debut + TRANSITION_IMAGES / fps / 2, transition: transitions[k + 1]! }));
}

// Une scène ne descend ni sous le minimum de son gabarit, ni sous sa voix (qui part 0,25 s après le début) + 0,35 s.
export function bornesDuree(s: Scene): [number, number] {
  return [Math.max(DUREE_MIN[s.type], s.voix?.duree ? Math.ceil((s.voix.duree + 0.6) * 10) / 10 : 0), 20];
}
