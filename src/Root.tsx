import type { ComponentType } from "react";
import { Composition } from "remotion";
import { DemoKit, IMAGES_DEMO } from "./libre/demo";
import { Film } from "./film/Film";
import { ImageFiligrane, type PropsFiligrane } from "./film/filigrane";
import { dimensions, dureeFilmImages, film, FPS, type Film as TFilm } from "./film/schema";

// Props par défaut pour le Studio : un film minimal, sans fichier externe.
const defaut: TFilm = {
  da: { fond: "#fbf8f1", texte: "#1d1410", accent: "#ff5a1f", police: null, logo: null, logoFond: null },
  scenes: [
    { type: "accroche", duree: 3.5, lignes: ["Un site en entrée, un film en sortie."] },
    { type: "fin", duree: 5, marque: "Motion-Studio", phrase: "Le moteur vidéo d’Alexis.", cta: "bun scripts/ms.ts film" },
  ],
  musique: null,
  format: "16:9",
  maquettes: "plat",
  voixOff: null,
};

export const Racine = () => (
  <>
  <Composition
    id="film"
    component={Film}
    schema={film}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={dureeFilmImages(defaut)}
    defaultProps={defaut}
    calculateMetadata={({ props }) => {
      const { largeur, hauteur } = dimensions(props.format);
      return { durationInFrames: dureeFilmImages(props), width: largeur, height: hauteur };
    }}
  />
  {/* Planche du kit des scènes libres (bun scripts/kit.ts) : props { format, sombre }. */}
  <Composition
    id="kit"
    component={DemoKit as unknown as ComponentType<Record<string, unknown>>}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={IMAGES_DEMO}
    defaultProps={{ format: "16:9", sombre: false }}
    calculateMetadata={({ props }) => {
      const { largeur, hauteur } = dimensions((props.format as TFilm["format"]) ?? "16:9");
      return { width: largeur, height: hauteur };
    }}
  />
  {/* Filigrane du forfait gratuit (lot 1.3) : une image, la pastille seule, incrustée après le rendu (src/rendu/filigrane.ts). */}
  <Composition
    id="filigrane"
    component={ImageFiligrane as unknown as ComponentType<Record<string, unknown>>}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={1}
    defaultProps={{ da: defaut.da, format: "16:9", largeur: 1920, hauteur: 1080 }}
    calculateMetadata={({ props }) => ({ width: (props as PropsFiligrane).largeur, height: (props as PropsFiligrane).hauteur })}
  />
  </>
);
