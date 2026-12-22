// Rendu d'un film dans la page (lot W1, décision W-9 : app de bureau et version web) : la composition du moteur
// (Film, moteur « web »), puis le son mis au niveau et la plage de couleur accordée au flux. Navigateur seulement.
// `resoudre` donne l'URL d'un fichier du film (blob: depuis OPFS, ou adresse du serveur local de l'app) ; `bruitage`
// celle d'un fichier du catalogue des bruitages.
import { renderMediaOnWeb, renderStillOnWeb } from "@remotion/web-renderer";
import type { FC } from "react";
import { Film } from "../film/Film";
import { MediaContexte } from "../film/media";
import { BruitagesContexte, type PisteBruitage } from "../film/moteur";
import { filmAvecSon } from "../film/preparation";
import { dimensions, dureeFilmImages, FPS, type Film as TFilm } from "../film/schema";
import { corrigerPlageCouleur, type Correction } from "./couleur";
import { mettreAuNiveauMp4, type BilanSon } from "./son";
import { gelerIntrinseques } from "../film/filigrane-dessin";
import { verrouillerConstructeurs } from "../libre/compilateur";
import { controlesParScene } from "../film/mise-en-page";

// Sonde de mise en page (src/film/lint.tsx, finitions web) : montée dans le film quand `lint` est donné ; elle écrit ses
// mesures dans la console (« MS_LINT: »), que l'appelant relève (src/web/page-rendu.ts). `images` : celles à mesurer
// (par défaut les images de contrôle de chaque scène) ; `filigrane` : zone du filigrane du forfait gratuit à garder libre.
export type SondeWeb = { images?: number[]; filigrane?: boolean };

export type OptionsRenduWeb = {
  film: TFilm;
  resoudre: (chemin: string) => string;
  bruitage?: (fichier: string) => string;
  pistesBruitages?: PisteBruitage[];
  conteneur?: "mp4" | "webm";
  // Capture « HTML-in-canvas » de Chrome (drawElementImage) au lieu du compositeur DOM de Remotion : garde
  // l'anti-tremblement (essai du lot W2, décision W-7). Chrome seulement ; ailleurs Remotion revient au compositeur.
  captureHtml?: boolean;
  // Sans fond, canal alpha (WebM seulement), comme `ms exporter --webm` (mesure du lot W2).
  transparent?: boolean;
  echelle?: number;
  lint?: SondeWeb;
  // Compte gratuit (lot 1.3) : intrinsèques gelés avant les scènes ; le filigrane, lui, est posé après coup ailleurs.
  durcir?: boolean;
  sansNiveau?: boolean;
  onProgress?: (progression: number) => void;
  onEtape?: (etape: "rendu" | "son" | "couleur" | "fini") => void;
  signal?: AbortSignal;
};
export type RenduWeb = { blob: Blob; son: BilanSon | null; couleur: Correction | null; secondes: { rendu: number; son: number } };

// Composition du film pour le moteur web : médias résolus par `resoudre`, bruitages par `bruitage`.
function composition(o: Pick<OptionsRenduWeb, "film" | "resoudre" | "bruitage" | "pistesBruitages" | "captureHtml" | "transparent" | "lint">) {
  const { largeur, hauteur } = dimensions(o.film.format);
  const props = { ...o.film, moteur: "web" as const, lint: !!o.lint, pistesBruitages: o.pistesBruitages, captureHtml: o.captureHtml === true, transparent: o.transparent === true,
    ...(o.lint?.images ? { imagesLint: o.lint.images } : {}), filigrane: o.lint?.filigrane === true };
  const Composant: FC<Record<string, unknown>> = (p) => (
    <MediaContexte.Provider value={o.resoudre}>
      <BruitagesContexte.Provider value={o.bruitage ?? ((f) => `bruitages/${f}`)}>
        <Film {...(p as unknown as typeof props)} />
      </BruitagesContexte.Provider>
    </MediaContexte.Provider>
  );
  return { props, largeur, hauteur, Composant };
}

/**
 * Images fixes du film (PNG), une par numéro d'image : aperçu des scènes libres du studio web (lot W7), mesurées aussi
 * par la sonde de mise en page (finitions web).
 */
export async function imagesFixesWeb(o: { film: TFilm; resoudre: (chemin: string) => string; images: number[]; signal?: AbortSignal }): Promise<Blob[]> {
  const { props, largeur, hauteur, Composant } = composition({ ...o, lint: { images: o.images } });
  const sortie: Blob[] = [];
  for (const frame of o.images) {
    const r = await renderStillOnWeb({
      composition: { id: "film", component: Composant, durationInFrames: Math.max(1, dureeFilmImages(o.film)), fps: FPS, width: largeur, height: hauteur, calculateMetadata: null },
      inputProps: props as unknown as Record<string, unknown>, frame, delayRenderTimeoutInMilliseconds: 30_000, signal: o.signal ?? null,
    });
    sortie.push(await r.blob({ format: "png" }));
  }
  return sortie;
}

/**
 * Contrôle de mise en page (finitions web) : chaque image de contrôle (controlesParScene) montée et mesurée par la sonde,
 * sans encodage. Les mesures partent dans la console ; l'appelant les relève. Rend les images contrôlées, par scène.
 */
export async function controleWeb(o: { film: TFilm; resoudre: (chemin: string) => string; filigrane?: boolean; signal?: AbortSignal; onProgress?: (p: number) => void }): Promise<number[][]> {
  const parScene = controlesParScene(o.film);
  const images = parScene.flat();
  const { props, largeur, hauteur, Composant } = composition({ ...o, lint: { images, filigrane: o.filigrane } });
  for (const [k, frame] of images.entries()) {
    o.onProgress?.(k / images.length);
    await renderStillOnWeb({
      composition: { id: "film", component: Composant, durationInFrames: Math.max(1, dureeFilmImages(o.film)), fps: FPS, width: largeur, height: hauteur, calculateMetadata: null },
      inputProps: props as unknown as Record<string, unknown>, frame, delayRenderTimeoutInMilliseconds: 30_000, signal: o.signal ?? null,
    });
  }
  return parScene;
}

export async function rendreFilmWeb(o: OptionsRenduWeb): Promise<RenduWeb> {
  const { props, largeur, hauteur, Composant } = composition(o);
  const conteneur = o.conteneur ?? "mp4";
  // Page d'un compte gratuit (quatrième retour du checker) : le filigrane n'est plus posé ici (il l'est après coup, hors
  // de la page des scènes : ffmpeg côté Bun, ou la page du studio) ; la page est seulement durcie, intrinsèques gelés
  // avant que les scènes ne se compilent (elles le font au montage du film, pendant le rendu).
  if (o.durcir) gelerIntrinseques(verrouillerConstructeurs);
  const t0 = performance.now();
  o.onEtape?.("rendu");
  const { getBlob } = await renderMediaOnWeb({
    composition: { id: "film", component: Composant, durationInFrames: Math.max(1, dureeFilmImages(o.film)), fps: FPS, width: largeur, height: hauteur, calculateMetadata: null },
    inputProps: props as unknown as Record<string, unknown>,
    container: conteneur, scale: o.echelle ?? 1, videoBitrate: "high", licenseKey: "free-license",
    // Sans voix, musique ni bruitages : pas de piste audio (le rendu serveur n'en a pas non plus).
    muted: !filmAvecSon(o.film, o.pistesBruitages ?? []),
    delayRenderTimeoutInMilliseconds: 60_000, signal: o.signal,
    // Sortie en mémoire : la cible OPFS par défaut (« web-fs ») bloque le rendu dans Safari 27.2 (essai du 8/12).
    outputTarget: "arraybuffer",
    pageResponsiveness: "disabled",
    allowHtmlInCanvas: o.captureHtml === true,
    transparent: o.transparent === true,
    onProgress: o.onProgress ? ({ progress }) => o.onProgress!(progress) : undefined,
  });
  let blob = await getBlob();
  const t1 = performance.now();
  let son: BilanSon | null = null;
  if (conteneur === "mp4" && !o.sansNiveau) {
    o.onEtape?.("son");
    const r = await mettreAuNiveauMp4(blob);
    if (r) { blob = r.sortie; son = r.bilan; }
  }
  const t2 = performance.now();
  let couleur: Correction | null = null;
  if (conteneur === "mp4") {
    o.onEtape?.("couleur");
    const octets = new Uint8Array(await blob.arrayBuffer());
    couleur = corrigerPlageCouleur(octets);
    if (couleur.modifie) blob = new Blob([octets], { type: "video/mp4" });
  }
  o.onEtape?.("fini");
  return { blob, son, couleur, secondes: { rendu: (t1 - t0) / 1000, son: (t2 - t1) / 1000 } };
}
