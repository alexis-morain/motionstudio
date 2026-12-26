// Image d'une scène, dessinée dans la page par la composition du rendu (lot B1) : aucun rendu du moteur, et elle suit
// les retouches. Montée seulement quand elle est à l'écran.
import { Thumbnail } from "@remotion/player";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Film } from "../../src/film/Film";
import { MediaContexte } from "../../src/film/media";
import { dimensions, dureeFilmImages, FPS, type Film as TFilm } from "../../src/film/schema";
import { nomsScenes } from "./Editeur";
import { tx } from "./i18n";
import { filmDesVignettes, vignettes } from "./storyboard-images";

/** Film des vignettes, suivi avec un léger retard : une phrase tapée ne redessine pas tout à chaque lettre. */
export function useFilmDesVignettes(f: TFilm | null, delai = 400): TFilm | null {
  const muet = useMemo(() => (f ? filmDesVignettes(f) : null), [f]);
  const [suivi, setSuivi] = useState(muet);
  useEffect(() => {
    if (!suivi) { setSuivi(muet); return; }
    const t = setTimeout(() => setSuivi(muet), delai);
    return () => clearTimeout(t);
  }, [muet]);
  return suivi;
}

export const Vignette = memo(function Vignette({ nom, film, scene }: { nom: string; film: TFilm; scene: number }) {
  const zone = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!zone.current) return;
    const o = new IntersectionObserver((e) => setVisible(e.some((x) => x.isIntersecting)), { rootMargin: "200px" });
    o.observe(zone.current);
    return () => o.disconnect();
  }, []);
  const { largeur, hauteur } = dimensions(film.format);
  const image = vignettes(film)[scene];
  const media = useMemo(() => (chemin: string) => `/media/${nom}/${chemin}`, [nom]);
  return (
    <span ref={zone} className="vignette-scene" aria-hidden="true" style={{ aspectRatio: `${largeur} / ${hauteur}` }}>
      {film.scenes[scene]?.type === "libre" ? (
        <span className="vignette-libre"><strong>{nomsScenes().libre}</strong><small>{tx().planche.libre}</small></span>
      ) : visible && image !== undefined ? (
        <MediaContexte.Provider value={media}>
          <Thumbnail component={Film} inputProps={film} frameToDisplay={image} durationInFrames={Math.max(1, dureeFilmImages(film))}
            fps={FPS} compositionWidth={largeur} compositionHeight={hauteur} style={{ width: "100%", height: "100%" }} />
        </MediaContexte.Provider>
      ) : null}
    </span>
  );
});
