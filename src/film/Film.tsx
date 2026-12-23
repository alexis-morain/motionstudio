import { loadFont } from "@remotion/fonts";
import { familleCss } from "./police-css";
import { slide } from "@remotion/transitions/slide";
import { fade } from "@remotion/transitions/fade";
import { rideau } from "./rideau";
import { linearTiming, TransitionSeries, type TransitionPresentation } from "@remotion/transitions";
import { raccord } from "./raccords";
import { transitionsDuFilm } from "./raccord";
import { appliquerTheme, couleurRideau, fondsDeTransition, themeDeScene } from "./temps-fort";
import { Fragment, useContext, useEffect, useMemo, useState } from "react";
import { insecablesScene } from "./typographie";
import { useRemotionEnvironment, getRemotionEnvironment, Sequence, useDelayRender, useVideoConfig } from "remotion";
import { BruitagesContexte, composantsMedias, fluideActif, formatPolice, MoteurContexte, type MoteurRendu, type PisteBruitage } from "./moteur";
import { useMedia } from "./media";
import { SondeMiseEnPage } from "./lint";
import { controlesParScene } from "./mise-en-page";
import { volumeMusique } from "./musique";
import { CadreContexte, cadreDe, DAContexte } from "../scenes/commun";
import { Accroche, Appareils, Chiffre, Citation, Fin, ImageScene, Mobile, Ouverture, Points, Sections, Site, Video } from "../scenes/scenes";
import { SceneLibre } from "../libre/SceneLibre";
import { bloquerFenetres, compiler, fermerEval } from "../libre/compilateur";
import { SousTitres } from "./sous-titres";
import { aDesSousTitres, lignesDeSousTitres, parametresSousTitres, type MotTemps } from "./sous-titres-texte";
import { Etapes, Graphique } from "../scenes/graphiques";
import { FaceCamera } from "../scenes/facecam";
import { TRANSITION_IMAGES, type Film as TFilm, type Scene, type Transition } from "./schema";

function SceneDe({ s }: { s: Scene }) {
  switch (s.type) {
    case "ouverture": return <Ouverture s={s} />;
    case "accroche": return <Accroche s={s} />;
    case "site": return <Site s={s} />;
    case "mobile": return <Mobile s={s} />;
    case "points": return <Points s={s} />;
    case "chiffre": return <Chiffre s={s} />;
    case "sections": return <Sections s={s} />;
    case "citation": return <Citation s={s} />;
    case "video": return <Video s={s} />;
    case "appareils": return <Appareils s={s} />;
    case "image": return <ImageScene s={s} />;
    case "fin": return <Fin s={s} />;
    case "libre": return <SceneLibre s={s} />;
    case "graphique": return <Graphique s={s} />;
    case "etapes": return <Etapes s={s} />;
    case "facecam": return <FaceCamera s={s} />;
  }
}

// Anti-tremblement : la scène est dessinée deux fois plus grande (zoom 2) puis réduite de moitié dans un contexte 3D.
// Le navigateur la peint en double définition et la réduit en douceur : un texte qui zoome lentement ne saute plus
// d'un pixel à l'autre. Sur un écran déjà en 2× (rendu 4K), le zoom reste à 1.
// Largeur et hauteur en pixels, pas en pourcentage : sous `zoom`, un pourcentage se résout contre le parent et la
// scène se mettrait en page dans un cadre deux fois trop petit.
export const RacineFluide = ({ actif, children }: { actif: boolean; children: React.ReactNode }) => {
  const { width, height } = useVideoConfig();
  if (!actif) return <>{children}</>;
  const zoom = typeof window !== "undefined" && window.devicePixelRatio >= 2 ? 1 : 2;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width, height, zoom, transform: `perspective(4000px) rotateX(0.001deg) scale(${1 / zoom})`,
      transformOrigin: "0 0", willChange: "transform" }}>
      {children}
    </div>
  );
};

// Transition d'entrée d'une scène : rideau d'accent, glissement (la suivante pousse la précédente) ou raccord.
// `avant` et `apres` : fonds des deux scènes (clair ou fort) ; le rideau évite la couleur de l'un ou l'autre.
function presentation(t: Transition, da: TFilm["da"], avant: string, apres: string): TransitionPresentation<Record<string, unknown>> {
  if (t === "rideau") return rideau({ couleur: couleurRideau(da, avant, apres) }) as TransitionPresentation<Record<string, unknown>>;
  if (t === "glissement") return slide({ direction: "from-right" }) as TransitionPresentation<Record<string, unknown>>;
  const f = fondsDeTransition(avant, apres);
  return raccord({ direction: t, fondSortant: f.sortant, fondEntrant: f.entrant }) as TransitionPresentation<Record<string, unknown>>;
}

// Charge la police de la DA avant la première image ; famille préfixée pour ne jamais prendre une police système.
function usePolice(da: TFilm["da"]) {
  const media = useMedia();
  const famille = da.police ? `DA ${da.police.famille}` : "sans-serif";
  // Attente rattachée à ce rendu : le rendu dans la page n'attend pas les attentes globales.
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [poignee] = useState(() => (da.police ? delayRender(`police ${famille}`) : null));
  useEffect(() => {
    if (!da.police || poignee === null) return;
    Promise.all(da.police.fichiers.map((f) => loadFont({ family: famille, url: media(f.chemin), weight: f.poids, format: formatPolice(f.chemin) })))
      .then(() => continueRender(poignee))
      .catch((e) => cancelRender(e));
  }, [da.police, famille, poignee, media, continueRender, cancelRender]);
  return famille;
}

// Bac à sable (lot 0.4) : dans la page de rendu, toutes les scènes libres du film sont compilées d'abord (cache du
// compilateur, échecs compris), puis l'évaluation de code est fermée (seconde CSP sans 'unsafe-eval') : une scène ne
// peut plus évaluer de chaîne, même par la fenêtre atteinte depuis le DOM. Pas dans le studio : la page du studio ne
// compile aucune scène (cadre à part). Rendu web aussi (retour du checker) : la page qui rend est une page à part (page
// de rendu du CLI, cadre isolé du studio web) ; l'origine y est écrite en clair (« 'self' » ne vaut rien dans un cadre
// sans origine), WebAssembly des encodeurs et workers de la page permis.
export function politiqueFermeture(moteur: MoteurRendu, adresse = typeof location === "undefined" ? "" : location.href): string {
  if (moteur !== "web") return "'self'";
  const origine = new URL(adresse).origin;
  return `${origine} 'wasm-unsafe-eval'; worker-src ${origine} blob:`;
}
// Environnement lu par le crochet : le rendu dans la page le pose dans un contexte, pas dans les globaux.
function useFermetureEval(scenes: Scene[], moteur: MoteurRendu) {
  const env = useRemotionEnvironment();
  useState(() => {
    if (!env.isRendering && !getRemotionEnvironment().isRendering) return 0;
    for (const s of scenes) {
      if (s.type !== "libre" || !s.code) continue;
      try { compiler(s.code); } catch { /* l'erreur revient, en cache, quand la scène s'affiche */ }
    }
    fermerEval(politiqueFermeture(moteur));
    bloquerFenetres();
    return 0;
  });
}

// Props hors schéma, posées par le rendu : `lint` monte la sonde de mise en page, `fluide: false` coupe l'anti-tremblement.
// `imagesLint` : images à contrôler à la place de celles par défaut (aperçu d'une scène libre).
// `transparent` : sans fond (WebM avec canal alpha) ; `calque: "sous-titres"` : seulement les sous-titres (lot 5.2).
// `moteur` : « web » pour @remotion/web-renderer (médias de @remotion/media, sans anti-tremblement) ; `pistesBruitages` :
// pistes de bruitage jouées dans la composition (rendu web ; le rendu serveur les mixe encore par ffmpeg).
export const Film = (f: TFilm & { lint?: boolean; fluide?: boolean; imagesLint?: number[]; transparent?: boolean; calque?: "sous-titres"; moteur?: MoteurRendu; captureHtml?: boolean; pistesBruitages?: PisteBruitage[] }) => {
  const moteur = f.moteur ?? "serveur";
  const { Audio } = composantsMedias(moteur);
  const fluide = fluideActif(f);
  useFermetureEval(f.scenes, moteur);
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const famille = usePolice(f.da);
  const transitions = transitionsDuFilm(f);
  const affichees = useMemo(() => f.scenes.map(insecablesScene), [f.scenes]); // espaces fines insécables (« choisir ? »)
  const media = useMedia();
  const bruitage = useContext(BruitagesContexte);
  // Voix off : chaque voix part 0,25 s après le début de sa scène ; la musique baisse pendant ces intervalles.
  const DECALAGE_VOIX = Math.round(0.25 * fps);
  const intervallesVoix: { debut: number; fin: number }[] = [];
  let debutScene = 0;
  for (const s of f.scenes) {
    if (s.voix?.duree) intervallesVoix.push({ debut: debutScene + DECALAGE_VOIX, fin: debutScene + DECALAGE_VOIX + Math.round(s.voix.duree * fps) });
    debutScene += Math.round(s.duree * fps) - TRANSITION_IMAGES;
  }
  // Temps forts : DA remplacée des scènes à fond fort (celle du film ailleurs, et partout en WebM transparent).
  const transparent = !!f.transparent || f.calque === "sous-titres";
  const daFilm = useMemo(() => ({ ...f.da, famille: `${familleCss(famille)}, sans-serif`, maquettes: f.maquettes ?? "plat", transparent }), [f.da, famille, f.maquettes, transparent]);
  const daScenes = useMemo(() => f.scenes.map((_, i) => {
    const th = themeDeScene(f, i, { transparent });
    return th ? { ...daFilm, ...appliquerTheme(f.da, th) } : daFilm;
  }), [f, daFilm, transparent]);
  const st = parametresSousTitres(cadreDe(width, height).forme, height);
  const cartons = (mots: MotTemps[]) => lignesDeSousTitres(mots, { caracteresMax: st.caracteresMax });
  // Sous-titres : les gabarits gardent leurs textes au-dessus de la pastille (deux lignes et sa marge).
  const avecSousTitres = !!f.sousTitres && aDesSousTitres(f);
  const basLibre = avecSousTitres ? Math.round(height - st.bas - st.taille * 3.1 - 20) : height;
  return (
    <MoteurContexte.Provider value={moteur}>
    <CadreContexte.Provider value={cadreDe(width, height, basLibre)}>
    <DAContexte.Provider value={daFilm}>
      {f.musique ? <Audio src={media(f.musique.chemin)} volume={(i) => volumeMusique(i, durationInFrames, fps, intervallesVoix)} /> : null}
      {f.pistesBruitages?.map((p, k) => (
        <Sequence key={`b${k}`} from={p.image} layout="none"><Audio src={bruitage(p.fichier)} volume={p.volume} /></Sequence>
      ))}
      <TransitionSeries>
        {f.scenes.map((s, i) => (
          <Fragment key={i}>
            {i > 0 ? (
              <TransitionSeries.Transition presentation={f.calque || f.transparent ? (fade() as TransitionPresentation<Record<string, unknown>>) : presentation(transitions[i]!, f.da, daScenes[i - 1].fond, daScenes[i].fond)} timing={linearTiming({ durationInFrames: TRANSITION_IMAGES })} />
            ) : null}
            <TransitionSeries.Sequence durationInFrames={Math.round(s.duree * fps)}>
              <DAContexte.Provider value={daScenes[i]}>
              {f.calque === "sous-titres" ? null : <RacineFluide actif={fluide}><SceneDe s={affichees[i]} /></RacineFluide>}
              {s.voix?.fichier ? (
                <Sequence from={DECALAGE_VOIX} layout="none">
                  <Audio src={media(s.voix.fichier)} />
                </Sequence>
              ) : null}
              {f.sousTitres && s.type === "facecam" && s.mots.length ? (
                <RacineFluide actif={fluide}><SousTitres cartons={cartons(s.mots)} /></RacineFluide>
              ) : null}
              {f.sousTitres && s.voix?.mots?.length ? (
                <Sequence from={DECALAGE_VOIX} layout="none">
                  <RacineFluide actif={fluide}><SousTitres cartons={cartons(s.voix.mots)} /></RacineFluide>
                </Sequence>
              ) : null}
              </DAContexte.Provider>
            </TransitionSeries.Sequence>
          </Fragment>
        ))}
      </TransitionSeries>
      {f.lint ? <SondeMiseEnPage images={f.imagesLint ?? controlesParScene(f, fps).flat()} /> : null}
    </DAContexte.Provider>
    </CadreContexte.Provider>
    </MoteurContexte.Provider>
  );
};
