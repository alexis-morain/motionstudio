// « Comment ça marche » (prise en main, 23/12) : la page courte que la barre latérale ouvre. Elle relance le guide du
// premier film et mène aux exemples.
import { ta } from "../i18n/aide";
import { lancerVisite } from "../Visite";
import { lancerTuto } from "../Tuto";

export function Aide() {
  const t = ta().page;
  return (
    <div className="page page-aide">
      <header className="barre-accueil"><h1>{t.titre}</h1></header>
      <p className="aide-intro">{t.intro}</p>
      <dl className="aide-sections">
        {t.sections.map((s) => (
          <div key={s.titre}>
            <dt>{s.titre}</dt>
            <dd>{s.texte}</dd>
          </div>
        ))}
      </dl>
      <div className="bienvenue-actions">
        <button type="button" className="principal" onClick={() => lancerVisite()}>{t.relancer}</button>
        <button type="button" onClick={lancerTuto}>{t.tuto}</button>
        <a href="#/exemples">{t.exemples}</a>
      </div>
    </div>
  );
}
