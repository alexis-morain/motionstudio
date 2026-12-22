import { Player, type PlayerRef } from "@remotion/player";
import { forwardRef, useEffect, useRef, useState } from "react";
import { Film } from "../../src/film/Film";
import { MediaContexte } from "../../src/film/media";
import { dimensions, dureeFilmImages, FPS, type Film as TFilm } from "../../src/film/schema";

// Aperçu en direct : la composition du rendu, lue par le Player de Remotion et ajustée à la place disponible.
export const Apercu = forwardRef<PlayerRef, { nom: string; film: TFilm }>(function Apercu({ nom, film }, ref) {
  const { largeur, hauteur } = dimensions(film.format);
  const zone = useRef<HTMLDivElement>(null);
  const [taille, setTaille] = useState({ l: 0, h: 0 });

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const ajuster = () => {
      const r = el.getBoundingClientRect();
      const echelle = Math.min(r.width / largeur, r.height / hauteur);
      setTaille({ l: Math.floor(largeur * echelle), h: Math.floor(hauteur * echelle) });
    };
    ajuster();
    const o = new ResizeObserver(ajuster);
    o.observe(el);
    return () => o.disconnect();
  }, [largeur, hauteur]);

  return (
    <div ref={zone} className="zone-apercu">
      {taille.l > 0 ? (
        <MediaContexte.Provider value={(chemin) => `/media/${nom}/${chemin}`}>
          <div className="lecteur" style={{ width: taille.l, height: taille.h }}>
            <Player
              ref={ref}
              component={Film}
              inputProps={film}
              durationInFrames={Math.max(1, dureeFilmImages(film))}
              fps={FPS}
              compositionWidth={largeur}
              compositionHeight={hauteur}
              style={{ width: "100%", height: "100%" }}
              controls
              loop
              initialFrame={dureeFilmImages(film) > 90 ? 45 : 0}
              clickToPlay
              acknowledgeRemotionLicense
            />
          </div>
        </MediaContexte.Provider>
      ) : null}
    </div>
  );
});
