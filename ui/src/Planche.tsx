// Planche (lot B1) : tout le storyboard en images, à relire avant de rendre. Choisir une scène ouvre ses champs.
import type { Film } from "../../src/film/schema";
import { nomsScenes, resumeScene } from "./Editeur";
import { secondes, tx } from "./i18n";
import { Vignette } from "./Vignette";

export function Planche({ nom, film, scenes, selection, selectionner, defautsDe, valider }: {
  nom: string; film: Film; scenes: Film["scenes"]; selection: number; selectionner: (i: number) => void; defautsDe: (i: number) => string[]; valider: () => void;
}) {
  const t = tx().planche;
  const portrait = film.format === "9:16" || film.format === "4:5";
  return (
    <div className="planche">
      <ol className={portrait ? "portrait" : ""} aria-label={t.aria}>
        {scenes.map((s, i) => (
          <li key={i}>
            <button type="button" aria-current={i === selection} onClick={() => selectionner(i)}>
              <Vignette nom={nom} film={film} scene={i} />
              <span className="planche-haut"><strong>{i + 1}. {nomsScenes()[s.type]}</strong><span>{secondes(s.duree)} s</span></span>
              <span className="planche-texte">{resumeScene(s)}</span>
              {defautsDe(i).map((m, k) => <span key={k} className="planche-defaut">{m.replace(/^(scène \d+ : |scene \d+: )/, "")}</span>)}
            </button>
          </li>
        ))}
      </ol>
      <div className="planche-pied">
        <span>{t.aide}</span>
        <button type="button" onClick={valider}>{t.valider}</button>
      </div>
    </div>
  );
}
