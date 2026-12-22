// Moteur de rendu du film (lot W1, décision W-9) : « serveur » (@remotion/renderer dans Chrome sans fenêtre, le rendu
// d'aujourd'hui) ou « web » (@remotion/web-renderer dans la page, app de bureau et version web). La composition est la
// même ; seuls changent les composants qui lisent vidéo et son, et l'anti-tremblement. Les scènes demandent leurs
// composants ici (`useMedias`) au lieu de les importer de remotion : un test le vérifie.
import { Audio as AudioWeb, Video as VideoWeb } from "@remotion/media";
import { createContext, useContext, type CSSProperties, type ReactElement } from "react";
import { Audio as AudioServeur, OffthreadVideo } from "remotion";

export type MoteurRendu = "serveur" | "web";
export type VolumeMedia = number | ((image: number) => number);
export type PropsVideo = { src: string; debutImage?: number; muet?: boolean; style?: CSSProperties };
export type PropsAudio = { src: string; volume?: VolumeMedia };
export type ComposantsMedias = { Video: (p: PropsVideo) => ReactElement | null; Audio: (p: PropsAudio) => ReactElement | null };

// Le rendu web ne capture ni OffthreadVideo ni l'Audio de remotion (Html5Audio en 4.0.549) : il lui faut ceux de
// @remotion/media. Le rendu serveur garde les siens tant qu'il sert (lot W2 le retire).
const WEB: ComposantsMedias = {
  // objectFit en prop : @remotion/media ignore celui du style (face caméra en « contain » en 9:16, vu le 8/12).
  Video: ({ src, debutImage, muet, style }) => {
    const { objectFit, ...reste } = style ?? {};
    return <VideoWeb src={src} trimBefore={debutImage} muted={muet} style={reste} {...(objectFit ? { objectFit: objectFit as "cover" } : {})} />;
  },
  Audio: ({ src, volume }) => <AudioWeb src={src} volume={volume} />,
};
const SERVEUR: ComposantsMedias = {
  Video: ({ src, debutImage, muet, style }) => <OffthreadVideo src={src} trimBefore={debutImage} muted={muet} style={style} />,
  Audio: ({ src, volume }) => <AudioServeur src={src} volume={volume} />,
};

export const composantsMedias = (m: MoteurRendu): ComposantsMedias => (m === "web" ? WEB : SERVEUR);

export const MoteurContexte = createContext<MoteurRendu>("serveur");
export const useMoteur = () => useContext(MoteurContexte);
export const useMedias = () => composantsMedias(useMoteur());

// Anti-tremblement (RacineFluide, zoom 2) : le compositeur DOM du rendu web place les mots d'après leurs boîtes mais
// dessine le texte à la taille calculée sans le zoom, donc à demi-taille (essai du 8/12). Coupé dans ce rendu
// (décision W-7), sauf avec la capture « HTML-in-canvas » de Chrome (`captureHtml`, essai du lot W2) qui peint la page
// réelle, zoom compris.
export const fluideActif = (p: { fluide?: boolean; moteur?: MoteurRendu; captureHtml?: boolean }) => p.fluide !== false && (p.moteur !== "web" || p.captureHtml === true);

// Format d'une police d'après son chemin : loadFont ne le devine pas d'une URL blob: (projets en OPFS).
export function formatPolice(chemin: string): "woff2" | "woff" | "opentype" | "truetype" | undefined {
  const ext = chemin.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext === "woff2" ? "woff2" : ext === "woff" ? "woff" : ext === "otf" ? "opentype" : ext === "ttf" ? "truetype" : undefined;
}

// Bruitages joués dans la composition (rendu web) : fichier du catalogue (bruitages/bruitages.json), image de départ,
// volume. Le chemin du fichier est résolu par la page qui rend (`BruitagesContexte`).
export type PisteBruitage = { fichier: string; image: number; volume: number };
export const BruitagesContexte = createContext<(fichier: string) => string>((f) => `bruitages/${f}`);
