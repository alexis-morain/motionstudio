// Médias de tous les films : enregistrements, images et plans générés, références, prises face caméra ; musiques et
// bruitages du studio. Chaque fichier s'ouvre dans son film.
import { useEffect, useState } from "react";
import { api, type Media, type Musique } from "../api";
import { credit, secondes, tx } from "../i18n";
import { useCapacites } from "../capacites";

export function Medias() {
  const t = tx();
  const [m, setM] = useState<{ fichiers: Media[]; musiques: Record<string, Musique>; bruitages: Record<string, { titre: string; nature: string; duree: number }> } | null>(null);
  const [type, setType] = useState("");
  const capacites = useCapacites();
  // Images et plans générés : proposés seulement si un service ou un outil local peut en produire, ou s'il y en a déjà.
  const GENERES = ["image-generee", "plan-genere"];
  const types = Object.entries(t.medias.types).filter(([k]) => !GENERES.includes(k) || capacites?.mediasPayants || (m?.fichiers ?? []).some((f) => f.type === k));
  useEffect(() => { api.medias().then(setM).catch(() => {}); }, []);
  const vus = (m?.fichiers ?? []).filter((f) => !type || f.type === type);
  return (
    <div className="page">
      <header className="barre-accueil"><h1>{t.medias.titre}</h1></header>
      <div className="filtres">
        <select aria-label={t.medias.typeAria} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t.medias.tous}</option>{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {m && !vus.length ? <p className="vide-page">{t.medias.vide}</p> : null}
      <ul className="grille-medias">
        {vus.map((f) => (
          <li key={`${f.film}/${f.chemin}`}>
            <a href={`#/${f.film}`} title={t.medias.ouvrir(f.film)}>
              {/\.(png|jpe?g|webp)$/.test(f.chemin) ? <img src={`/media/${f.film}/${f.chemin}`} alt="" loading="lazy" /> : <video src={`/media/${f.film}/${f.chemin}#t=1`} muted preload="metadata" />}
            </a>
            <span className="meta">{t.medias.types[f.type]} · <span translate="no">{f.film}</span></span>
          </li>
        ))}
      </ul>
      {Object.keys(m?.musiques ?? {}).length || capacites?.mediasPayants ? <section className="etape">
        <h2>{t.medias.musiques}</h2>
        <ul className="liste-simple">{Object.entries(m?.musiques ?? {}).map(([k, x]) => <li key={k}><strong>{x.titre}</strong> <span className="aide">{t.musiques[k] ?? x.caractere} · {credit(x.credit)}</span></li>)}
          {capacites?.mediasPayants ? <li><strong>{t.medias.musiqueOriginale}</strong> <span className="aide">{t.medias.originaleAide}</span></li> : null}</ul>
      </section> : null}
      {Object.keys(m?.bruitages ?? {}).length ? <section className="etape">
        <h2>{t.medias.bruitages}</h2>
        <ul className="liste-simple">{Object.entries(m?.bruitages ?? {}).map(([k, x]) => <li key={k}><strong>{t.bruitages[k] ?? x.titre}</strong> <span className="aide">{t.natures[x.nature] ?? x.nature} · {secondes(x.duree)} s</span></li>)}</ul>
      </section> : null}
    </div>
  );
}
