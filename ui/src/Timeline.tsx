// Timeline du studio (lot 3.2) : les scènes à l'échelle de leur durée, une poignée pour l'allonger ou la raccourcir
// (bornée par sa voix), et les pistes transitions, voix (forme d'onde), sous-titres, bruitages et musique.
// Pas d'images clés ni de calques libres : la scène reste un gabarit ou une scène libre.
import type { PlayerRef } from "@remotion/player";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { FPS, type Film, type Scene } from "../../src/film/schema";
import { bornesDuree, coupesDuFilm, placerScenes } from "../../src/film/timeline";
import { reperesBruitages } from "../../src/film/reperes-sfx";
import { lignesDeSousTitres, parametresSousTitres } from "../../src/film/sous-titres-texte";
import { cadreDe } from "../../src/scenes/commun";
import { dimensions } from "../../src/film/schema";
import { nomsScenes, resumeScene } from "./Editeur";
import { secondes, tx } from "./i18n";
import { useImageLecteur } from "./lecteur";
import { avecJeton } from "./api";
import { formeVignette } from "./storyboard-images";
import { Vignette } from "./Vignette";

const sec = secondes;
/** Gouttière des noms de pistes, à gauche : rien n'y est posé, les noms ne recouvrent plus le début du film. */
const GOUTTIERE = 92;
const HAUTEUR_VIGNETTE = 46;

function Onde({ nom, fichier, largeur, hauteur }: { nom: string; fichier: string; largeur: number; hauteur: number }) {
  const [c, setC] = useState<number[]>([]);
  useEffect(() => {
    let vivant = true;
    fetch(`/api/films/${nom}/forme?f=${encodeURIComponent(fichier)}&cases=${Math.max(8, Math.min(400, Math.round(largeur / 3)))}`, avecJeton())
      .then((r) => (r.ok ? r.json() : [])).then((x) => vivant && setC(x)).catch(() => {});
    return () => { vivant = false; };
  }, [nom, fichier, largeur]);
  if (!c.length) return null;
  const pas = largeur / c.length;
  return (
    <svg aria-hidden="true" width={largeur} height={hauteur} className="onde">
      {c.map((v, i) => <rect key={i} x={i * pas} y={(hauteur * (1 - v)) / 2} width={Math.max(1, pas - 1)} height={Math.max(1, hauteur * v)} rx={0.5} />)}
    </svg>
  );
}

export function Timeline({ f, vignettes, nom, selection, selectionner, majDuree, lecteur, defautsDe, fige }: {
  f: Film; vignettes: Film | null; nom: string; selection: number; selectionner: (i: number) => void; majDuree: (i: number, d: number) => void;
  lecteur: RefObject<PlayerRef | null>; defautsDe: (i: number) => string[]; fige?: boolean;
}) {
  const t = tx().timeline;
  const courtes = tx().transitionsCourtes;
  const zone = useRef<HTMLDivElement>(null);
  const [largeurZone, setLargeurZone] = useState(800);
  const [tete, setTete] = useState(0);
  const places = useMemo(() => placerScenes(f), [f]);
  const total = places.at(-1)?.fin ?? 1;
  const pps = Math.max(18, (largeurZone - GOUTTIERE - 24) / total);
  // Un bloc s'arrête où la scène suivante commence (le chevauchement de la transition se lit sur la piste
  // des transitions) : aucun bloc n'en cache un autre.
  const largeurBloc = (i: number) => ((i < places.length - 1 ? places[i + 1].debut : places[i].fin) - places[i].debut) * pps - 4;
  const format = dimensions(f.format);
  const forme = (i: number) => formeVignette(largeurBloc(i), HAUTEUR_VIGNETTE, format.largeur / format.hauteur);
  const coupes = useMemo(() => coupesDuFilm(f), [f]);
  const sons = useMemo(() => (f.bruitages ? reperesBruitages(f) : []), [f]);
  const cartons = useMemo(() => {
    if (!f.sousTitres) return [];
    const { largeur, hauteur } = dimensions(f.format);
    const { caracteresMax } = parametresSousTitres(cadreDe(largeur, hauteur).forme, hauteur);
    return f.scenes.flatMap((s, i) => (s.voix?.mots?.length ? lignesDeSousTitres(s.voix.mots, { caracteresMax }).map((c) => ({ ...c, debut: c.debut + places[i].debut + 0.25, fin: c.fin + places[i].debut + 0.25 })) : []));
  }, [f, places]);

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const o = new ResizeObserver(() => setLargeurZone(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useImageLecteur(lecteur, (image) => setTete(image / FPS));

  // Poignée : glisser le bord droit d'une scène change sa durée, au dixième de seconde, dans ses bornes.
  const glisser = (i: number, s: Scene) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const x0 = e.clientX;
    const d0 = s.duree;
    const [min, max] = bornesDuree(s);
    const bouger = (m: PointerEvent) => majDuree(i, Math.min(max, Math.max(min, Math.round((d0 + (m.clientX - x0) / pps) * 10) / 10)));
    const lacher = () => { removeEventListener("pointermove", bouger); removeEventListener("pointerup", lacher); };
    addEventListener("pointermove", bouger);
    addEventListener("pointerup", lacher);
  };
  const chercher = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    lecteur.current?.seekTo(Math.max(0, Math.round(((e.clientX - r.left) / pps) * FPS)));
  };
  const x = (t: number) => GOUTTIERE + t * pps;
  const largeur = Math.max(largeurZone, x(total) + 16);
  const pas = pps > 60 ? 1 : pps > 25 ? 2 : 5;

  return (
    <div ref={zone} className="timeline" aria-label={t.aria}>
      <div className="timeline-contenu" style={{ width: largeur }}>
        <div className="piste regle" onClick={chercher} style={{ marginLeft: GOUTTIERE, width: total * pps }} title={t.regle}>
          {Array.from({ length: Math.floor(total / pas) + 1 }, (_, k) => <span key={k} style={{ left: k * pas * pps }}>{k * pas} s</span>)}
        </div>
        <div className="piste scenes" role="list">
          {f.scenes.map((s, i) => (
            <div key={i} role="listitem" className={`bloc-scene ${i === selection ? "active" : ""}`} style={{ left: x(places[i].debut), width: largeurBloc(i) }}>
              <button type="button" className="bloc-corps" onClick={() => selectionner(i)} aria-current={i === selection} title={resumeScene(s)}>
                <span className="bloc-haut"><strong>{nomsScenes()[s.type]}</strong><span>{sec(s.duree)} s</span></span>
                <span className="bloc-bas">
                  {vignettes ? <span className="bloc-vignette" style={{ width: forme(i).largeur, height: HAUTEUR_VIGNETTE }}><Vignette nom={nom} film={vignettes} scene={i} /></span> : null}
                  <span className={vignettes && !forme(i).texte ? "visuellement-cache" : "bloc-texte"}>{resumeScene(s)}</span>
                </span>
                {defautsDe(i).length ? <span className="tuile-lint" title={defautsDe(i).join("\n")}>{t.miseEnPage}</span> : null}
              </button>
              <span className="poignee" role="slider" aria-label={t.dureeScene(i + 1)} aria-valuenow={s.duree} aria-valuemin={bornesDuree(s)[0]} aria-valuemax={20} aria-disabled={fige || undefined}
                tabIndex={fige ? -1 : 0} onPointerDown={fige ? undefined : glisser(i, s)}
                onKeyDown={(e) => {
                  if (fige) return;
                  const [min, max] = bornesDuree(s);
                  if (e.key === "ArrowRight") majDuree(i, Math.min(max, Math.round((s.duree + 0.1) * 10) / 10));
                  if (e.key === "ArrowLeft") majDuree(i, Math.max(min, Math.round((s.duree - 0.1) * 10) / 10));
                }} />
            </div>
          ))}
          <span className="nom-piste" aria-hidden="true">{t.scenes}</span>
        </div>
        <div className="piste fine" aria-label={t.transitions}>
          <span className="nom-piste">{t.transitions}</span>
          {coupes.map((c, k) => <span key={k} className="marque-transition" style={{ left: x(c.t) }} title={courtes?.[c.transition] ?? c.transition}>{courtes?.[c.transition] ?? c.transition}</span>)}
        </div>
        {f.scenes.some((s) => s.voix?.texte) ? (
          <div className="piste voix" aria-label={t.voix}>
            <span className="nom-piste">{t.voix}</span>
            {f.scenes.map((s, i) => (s.voix?.texte ? (
              <span key={i} className={`bloc-voix ${s.voix.fichier ? "" : "a-faire"}`} title={s.voix.texte}
                style={{ left: x(places[i].debut + 0.25), width: Math.max(12, (s.voix.duree ?? s.voix.texte.split(/\s+/).length * 0.36) * pps) }}>
                {s.voix.fichier ? <Onde nom={nom} fichier={s.voix.fichier} largeur={Math.max(12, (s.voix.duree ?? 1) * pps)} hauteur={20} /> : <small>{(s.voix.duree ?? s.voix.texte.split(/\s+/).length * 0.36) * pps >= 86 ? t.aSynthetiser : "…"}</small>}
              </span>
            ) : null))}
          </div>
        ) : null}
        {cartons.length ? (
          <div className="piste fine" aria-label={t.sousTitres}>
            <span className="nom-piste">{t.sousTitres}</span>
            {cartons.map((c, k) => <span key={k} className="bloc-carton" style={{ left: x(c.debut), width: Math.max(4, (c.fin - c.debut) * pps - 2) }} title={c.mots.map((m) => m.texte).join(" ")} />)}
          </div>
        ) : null}
        {sons.length ? (
          <div className="piste fine" aria-label={t.bruitages}>
            <span className="nom-piste">{t.bruitages}</span>
            {sons.map((r, k) => <span key={k} className={`marque-son ${r.nature}`} style={{ left: x(r.image / FPS) }} title={tx().natures[r.nature] ?? r.nature} />)}
          </div>
        ) : null}
        {f.scenes.some((s) => s.type === "facecam") ? (
          <div className="piste fine" aria-label={t.faceCamera}>
            <span className="nom-piste">{t.faceCamera}</span>
            {f.scenes.flatMap((s, i) => (s.type === "facecam" ? s.reperes.map((r, k) => (
              <span key={`${i}-${k}`} className={`marque-repere ${r.type}`} style={{ left: x(places[i].debut + r.t) }} title={t.repere(r.type === "insert", r.mot)} />
            )) : []))}
          </div>
        ) : null}
        {f.musique ? (
          <div className="piste voix" aria-label={t.musique}>
            <span className="nom-piste">{t.musique}</span>
            <span className="bloc-musique" style={{ left: x(0), width: total * pps }} title={f.musique.credit}>
              <Onde nom={nom} fichier={f.musique.chemin} largeur={total * pps} hauteur={20} />
            </span>
          </div>
        ) : null}
        <div className="tete-lecture" style={{ left: x(tete) }} aria-hidden="true" />
      </div>
    </div>
  );
}
