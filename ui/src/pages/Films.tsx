// Tous les films : recherche, filtres par format et par état, ouverture, duplication, corbeille.
import { useMemo, useState } from "react";
import { Accueil, Importer } from "../Accueil";
import type { Resume } from "../api";
import { tx } from "../i18n";

export function Films({ films, rafraichir }: { films: Resume[]; rafraichir: () => void }) {
  const t = tx();
  const [q, setQ] = useState("");
  const [format, setFormat] = useState("");
  const [etat, setEtat] = useState("");
  const vus = useMemo(() => films.filter((f) => (!q || `${f.titre} ${f.nom} ${f.url}`.toLowerCase().includes(q.toLowerCase()))
    && (!format || f.format === format) && (!etat || f.etat === etat)), [films, q, format, etat]);
  return (
    <div className="page">
      <header className="barre-accueil"><h1>{t.accueil.films}</h1><span className="aide">{t.films.surTotal(vus.length, films.length)}</span><span className="pousse" /><Importer rafraichir={rafraichir} /></header>
      <div className="filtres">
        <input type="search" placeholder={t.films.rechercher} aria-label={t.films.rechercher} value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label={t.commun.format} value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="">{t.films.tousFormats}</option>{["16:9", "4:5", "1:1", "9:16"].map((f) => <option key={f}>{f}</option>)}
        </select>
        <select aria-label={t.films.etat} value={etat} onChange={(e) => setEtat(e.target.value)}>
          <option value="">{t.films.tousEtats}</option><option value="film">{t.accueil.etats.film}</option><option value="storyboard">{t.accueil.etats.storyboard}</option><option value="etude">{t.accueil.etats.etude}</option>
        </select>
      </div>
      {films.length && !vus.length ? (
        <div className="vide-page"><p>{t.films.aucun}</p><button type="button" onClick={() => { setQ(""); setFormat(""); setEtat(""); }}>{t.films.effacer}</button></div>
      ) : <Accueil films={vus} rafraichir={rafraichir} sansEntete />}
    </div>
  );
}
