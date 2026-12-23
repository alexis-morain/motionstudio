// Un vrai film d'exemple pour l'accueil (23/12) : la meilleure preuve de la page, donc grand (F4 : environ 45 % de la
// fenêtre à 1440 px, pleine largeur sous la promesse sur un téléphone). Muet, en boucle, lancé seul sauf si le système
// demande moins de mouvement ; contrôles natifs (lecture, pause, plein écran) atteignables au clavier.
import { EXEMPLES, mediaExemple } from "../../../src/exemples/catalogue";
import { phrasePreuve } from "../../../src/exemples/preuve";
import { langue } from "../i18n";
import { textesExemples } from "../pages/Exemples";

const mouvementReduit = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ExempleVedette({ slug }: { slug?: string }) {
  const e = EXEMPLES.find((x) => x.slug === slug) ?? EXEMPLES[0];
  if (!e) return null;
  const t = textesExemples();
  const [l, h] = e.preuve.format.split(":");
  return (
    <figure className="ex-vedette">
      <div className="ex-video" style={{ aspectRatio: `${l} / ${h}` }}>
        <video src={mediaExemple(e.slug, "apercu.mp4")} poster={mediaExemple(e.slug, "poster.jpg")} muted playsInline loop controls
          autoPlay={!mouvementReduit()} preload="metadata" aria-label={t.lecture(e.titre)} />
      </div>
      <figcaption className="ex-legende">
        <p>{t.vedetteLegende(e.titre, phrasePreuve(e.preuve, langue() === "en" ? "en" : "fr"))}</p>
        <a className="bouton" href="#/exemples">{t.vedetteLien}</a>
      </figcaption>
    </figure>
  );
}
