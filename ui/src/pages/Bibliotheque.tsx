// Bibliothèque des scènes libres (lot 1.5) : résumé, emplacements, validation par Alexis, corbeille.
import { useEffect, useState } from "react";
import { api, type EntreeBiblio } from "../api";
import { message, tx } from "../i18n";

export function Bibliotheque() {
  const t = tx();
  const [entrees, setEntrees] = useState<EntreeBiblio[] | null>(null);
  const [erreur, setErreur] = useState("");
  const charger = () => api.bibliotheque().then(setEntrees).catch((e) => setErreur(message(e.message)));
  useEffect(() => { charger(); }, []);
  const agir = (f: () => Promise<unknown>) => f().then(charger).catch((e) => setErreur(message(e.message)));
  return (
    <div className="page">
      <header className="barre-accueil"><h1>{t.bibliotheque.titre}</h1></header>
      <p className="aide">{t.bibliotheque.intro}</p>
      {erreur ? <p className="erreur">{erreur}</p> : null}
      {entrees && !entrees.length ? <p className="vide-page">{t.bibliotheque.vide}</p> : null}
      <ul className="liste-fiches">
        {entrees?.map((e) => (
          <li key={e.slug} className="fiche">
            <div className="fiche-tete"><strong translate="no">{e.slug}</strong>{e.valide ? <span className="etiquette-ok">{t.bibliotheque.validee}</span> : <span className="etiquette-attente">{t.bibliotheque.aValider}</span>}</div>
            {/* Résumé et emplacements : écrits par Claude à l'ajout de la scène, dans la langue de ce moment-là. */}
            <p translate="no">{e.resume}</p>
            <p className="aide">{t.commun.dureeModele(e.duree[0], e.duree[1])} · {e.formats.join(", ")}{e.origine ? <>{t.bibliotheque.depuis("")}<span translate="no">{e.origine}</span></> : ""}</p>
            <p className="aide">{t.bibliotheque.emplacements}<span translate="no">{e.emplacements.map((x) => `${x.chemin} (${x.type}${x.max ? `, ${x.max}` : ""})`).join(", ")}</span></p>
            <div className="rangee">
              {!e.valide ? <button type="button" onClick={() => agir(() => api.validerEntree(e.slug))}>{t.bibliotheque.valider}</button> : null}
              <button type="button" className="lien" onClick={() => { if (confirm(t.bibliotheque.corbeilleConfirmer(e.slug))) agir(() => api.supprimerEntree(e.slug)); }}>{t.commun.mettreCorbeille}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
