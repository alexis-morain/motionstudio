import { Player, type PlayerRef } from "@remotion/player";
import { forwardRef, useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Film } from "../../src/film/Film";
import { MediaContexte } from "../../src/film/media";
import { dimensions, dureeFilmImages, FPS, type Film as TFilm } from "../../src/film/schema";
import { bandesDe, type Reseau } from "../../src/film/zones-reseaux";
import { tx } from "./i18n";
import { viser, type Vise } from "./viser";

// Aperçu en direct : la composition du rendu, lue par le Player de Remotion et ajustée à la place disponible.
export const Apercu = forwardRef<PlayerRef, { nom: string; film: TFilm; depart?: number; choisir?: (v: Vise) => void; reseau?: Reseau | null }>(function Apercu({ nom, film, depart, choisir, reseau }, ref) {
  const lecteur = useRef<PlayerRef | null>(null);
  const brancher = useCallback((p: PlayerRef | null) => {
    lecteur.current = p;
    if (typeof ref === "function") ref(p); else if (ref) ref.current = p;
  }, [ref]);
  const [survol, setSurvol] = useState<{ x: number; y: number; l: number; h: number } | null>(null);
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

  // Clic dans l'image (lot B3) : à l'arrêt, un élément du film s'ouvre dans l'inspecteur ; ailleurs, lecture ou pause.
  const surFilm = (e: MouseEvent): Element | null => {
    const conteneur = lecteur.current?.getContainerNode();
    const racine = conteneur?.querySelector(".__remotion-player");
    const cible = e.target as Element;
    // Les commandes couvrent l'image : leur calque vide compte comme l'image, leurs boutons non.
    return racine && (racine.contains(cible) || cible === racine.parentElement || cible.parentElement === conteneur) ? racine : null;
  };
  const sousPointeur = (e: MouseEvent) => {
    const racine = choisir && !lecteur.current?.isPlaying() ? surFilm(e) : null;
    return racine ? viser(film, lecteur.current!.getCurrentFrame(), racine, e.clientX, e.clientY) : null;
  };
  const survoler = (e: MouseEvent<HTMLElement>) => {
    const v = sousPointeur(e);
    const o = e.currentTarget.getBoundingClientRect();
    setSurvol(v ? { ...v.cadre, x: v.cadre.x - o.left, y: v.cadre.y - o.top } : null);
  };
  const cliquer = (e: MouseEvent) => {
    if (!surFilm(e)) return;
    const v = sousPointeur(e);
    setSurvol(null);
    if (v) choisir!(v); else lecteur.current?.toggle();
  };

  return (
    <div ref={zone} className="zone-apercu">
      {taille.l > 0 ? (
        <MediaContexte.Provider value={(chemin) => `/media/${nom}/${chemin}`}>
          <div className={`lecteur ${survol ? "vise" : ""}`} style={{ width: taille.l, height: taille.h }} onMouseMove={survoler} onMouseLeave={() => setSurvol(null)} onClick={cliquer}>
            <Player
              ref={brancher}
              component={Film}
              inputProps={film}
              durationInFrames={Math.max(1, dureeFilmImages(film))}
              fps={FPS}
              compositionWidth={largeur}
              compositionHeight={hauteur}
              style={{ width: "100%", height: "100%" }}
              controls
              loop
              initialFrame={Math.min(depart ?? (dureeFilmImages(film) > 90 ? 45 : 0), Math.max(0, dureeFilmImages(film) - 1))}
              clickToPlay={false}
              acknowledgeRemotionLicense
            />
            {reseau ? (
              <div className="zones-reseau" role="img" aria-label={tx().zones.aria(reseau)}>
                {bandesDe(reseau).map((b) => (
                  <span key={b.cote} className={b.cote} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.l * 100}%`, height: `${b.h * 100}%` }}><em>{tx().zones[b.cote]}</em></span>
                ))}
              </div>
            ) : null}
            {survol ? <span className="cadre-vise" style={{ left: survol.x - 6, top: survol.y - 4, width: survol.l + 12, height: survol.h + 8 }} /> : null}
          </div>
        </MediaContexte.Provider>
      ) : null}
    </div>
  );
});
