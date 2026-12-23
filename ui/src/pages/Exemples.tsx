// Galerie d'exemples (23/12) : six films faits par le moteur, chacun avec sa preuve (temps, essais, coût, retouches) et
// « Créer un film comme celui-ci », qui ouvre Nouveau film avec le gabarit de l'exemple (jamais le film lui-même).
import { useRef, useState } from "react";
import { EXEMPLES, mediaExemple, type Exemple } from "../../../src/exemples/catalogue";
import { dureeLisible, lienCreer, phrasePreuve } from "../../../src/exemples/preuve";
import { langue, nombre } from "../i18n";
import { exemplesEn } from "../i18n/exemples-en";
import { exemplesFr } from "../i18n/exemples-fr";
import "../exemples/exemples.css";
import { DEPOT_SOURCE } from "../../../src/libre";

export const textesExemples = () => (langue() === "en" ? exemplesEn : exemplesFr);

const mouvementReduit = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const hote = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** Vidéo muette d'un exemple : poster, rien de chargé avant la lecture, lecture au survol (sauf mouvement réduit) ou au clic. */
export function VideoExemple({ e, avecSon }: { e: Exemple; avecSon?: boolean }) {
  const t = textesExemples();
  const ref = useRef<HTMLVideoElement>(null);
  const [son, setSon] = useState(false);
  const jouer = () => { const v = ref.current; if (v && v.paused) v.play().catch(() => {}); };
  const arreter = () => { const v = ref.current; if (v && !son) v.pause(); };
  const [l, h] = e.preuve.format.split(":");
  return (
    <div className="ex-video" style={{ aspectRatio: `${l} / ${h}` }}
      onMouseEnter={() => { if (!mouvementReduit()) jouer(); }} onMouseLeave={arreter}>
      <video ref={ref} src={mediaExemple(e.slug, "apercu.mp4")} poster={mediaExemple(e.slug, "poster.jpg")} muted={!son} playsInline loop={!son}
        preload="none" controls={son} aria-label={t.lecture(e.titre)} tabIndex={son ? undefined : -1}
        onClick={() => { const v = ref.current; if (!v || son) return; if (v.paused) jouer(); else v.pause(); }} />
      {avecSon && !son ? (
        <button type="button" className="ex-son" onClick={() => { const v = ref.current; setSon(true); if (v) { v.currentTime = 0; v.muted = false; v.play().catch(() => {}); } }}>
          {t.regarder}
        </button>
      ) : null}
    </div>
  );
}

function coutTexte(e: Exemple): string {
  const t = textesExemples();
  const p = e.preuve;
  if (p.coutReel > 0) return t.coutReel(langue() === "en" ? `$${nombre(p.coutReel, 2)}` : `${nombre(p.coutReel, 2)} $`);
  return t.cout(langue() === "en" ? `$${nombre(p.coutEquivalentApi, 2)}` : `${nombre(p.coutEquivalentApi, 2)} $`);
}

function FicheExemple({ e, premier, dernier }: { e: Exemple; premier: boolean; dernier: boolean }) {
  const t = textesExemples();
  const lg = langue() === "en" ? "en" : "fr";
  const p = e.preuve;
  const source = p.source.type === "site" ? t.depuisSite(hote(p.source.url)) : t.depuisBrief;
  return (
    <li className={`ex-fiche ex-${p.format.replace(":", "x")}${premier ? " ex-premier" : dernier ? " ex-dernier" : ""}`}>
      <VideoExemple e={e} avecSon />
      <div className="ex-texte">
        <h2 translate="no">{e.titre}{e.fictive ? <span className="ex-fictive">{t.fictive}</span> : null}</h2>
        <p className="ex-meta">{t.modeles[p.modele] ?? p.modele} · {p.format} · {t.dureeFilm(nombre(p.dureeFilm, 1))} · {source}</p>
        <p>{e.montre[lg]}</p>
        <p className="ex-preuve">{phrasePreuve(p, lg)}. {coutTexte(e)}</p>
        <details className="ex-details">
          <summary>{t.comment}</summary>
          <ul>{p.etapes.map((s, i) => <li key={i}>{t.etape(t.etapes[s.etape] ?? s.etape, dureeLisible(s.secondes, lg), s.code === 0)}</li>)}</ul>
          <h3>{t.retouches}</h3>
          {e.retouches.length ? <ul>{e.retouches.map((r, i) => <li key={i}>{r[lg]}</li>)}</ul> : <p>{t.sansRetouche}</p>}
          <p><a href={`${DEPOT_SOURCE}/blob/main/docs/exemples.md#${e.slug}`} target="_blank" rel="noreferrer">{t.commandes}</a></p>
        </details>
        <a className="bouton" href={lienCreer(e.gabarit)}>{t.creer}</a>
      </div>
    </li>
  );
}

export function Exemples() {
  const t = textesExemples();
  return (
    <div className="exemples-page">
      <header className="ex-tete">
        <h1>{t.titre}</h1>
        <p>{t.intro}</p>
      </header>
      {EXEMPLES.length ? (
        <ul className="ex-grille">{EXEMPLES.map((e, i) => <FicheExemple key={e.slug} e={e} premier={i === 0} dernier={i > 0 && i === EXEMPLES.length - 1} />)}</ul>
      ) : <p className="aide">{t.vide}</p>}
    </div>
  );
}
