// Accueil sans film (prise en main, 23/12) : ce que fait le studio, comment un film se fait (le chemin dessiné comme
// la timeline de l'éditeur, pas en cartes numérotées), ce qu'il faut (un modèle d'IA branché), et le premier film
// guidé. `vedette` : un vrai film d'exemple (branche exemples) ; sans lui, rien à la place.
import type { ReactNode } from "react";
import { useCapacites } from "./capacites";
import { ta } from "./i18n/aide";
import { lancerVisite } from "./Visite";
import { lancerTuto } from "./Tuto";
import { estWeb } from "./web";
import { versionPublique } from "../../src/forfait/cle";
import { LIEN_REGLAGES_APP } from "../../src/libre";

// Poids des segments du chemin : à peu près la part de chaque étape dans le temps d'un premier film (docs/premier-usage.md).
const POIDS = [2, 3, 3];

export function Bienvenue({ vedette }: { vedette?: ReactNode }) {
  const t = ta().bienvenue;
  const web = estWeb();
  const capacites = useCapacites();
  const chemin = web ? t.cheminWeb : t.chemin;
  const app = versionPublique() && !web;
  const lien = web ? "#/reglages/claude" : app ? LIEN_REGLAGES_APP : "#/reglages/integrations";
  return (
    <section className={`bienvenue${vedette ? " avec-vedette" : ""}`} aria-labelledby="bienvenue-titre">
      <div className="bienvenue-texte">
        <h1 id="bienvenue-titre">{t.titre}</h1>
        <p className="bienvenue-intro">{web ? t.texteWeb : t.texte}</p>
        <ol className="chemin" aria-label={t.cheminAria}>
          {chemin.map((c, i) => (
            <li key={c.titre} style={{ flexGrow: POIDS[i] }} className={`chemin-${i}`}>
              <strong>{c.titre}</strong>
              <span>{c.texte}</span>
            </li>
          ))}
        </ol>
        <p className="aide">{t.duree}</p>
        {capacites ? (
          <p className={`etat-modele ${capacites.claudePret ? "pret" : "absent"}`} role="status">
            <span className="pastille-etat" aria-hidden="true" />
            {capacites.claudePret ? t.modelePret : <>{t.modeleAbsent} <a href={lien} {...(app ? { target: "_blank", rel: "noreferrer" } : {})}>{web ? t.brancherWeb : t.brancher}</a></>}
          </p>
        ) : null}
        <div className="bienvenue-actions">
          <button type="button" className="principal" onClick={() => lancerVisite()}>{t.commencer}</button>
          <span className="bienvenue-liens">
            <button type="button" className="lien" onClick={lancerTuto}>{ta().tuto.ouvrir}</button>
            <a href="#/exemples">{t.exemples}</a>
            <a href="#/aide">{t.commentCaMarche}</a>
          </span>
        </div>
      </div>
      {vedette ? <div className="bienvenue-vedette">{vedette}</div> : null}
    </section>
  );
}
