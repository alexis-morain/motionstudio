import { useEffect, useState } from "react";
import { api, type Modele, type Resume } from "./api";
import { IconeCopie, IconeCorbeille, IconeEnvoi, IconePlus } from "./icones";
import { ilYa, message, travail, tx } from "./i18n";
import { descriptionModele } from "./Nouveau";
import { Bienvenue } from "./Bienvenue";
import { ExempleVedette } from "./exemples/ExempleVedette";
import { noterPremierLancement } from "./Visite";
import { proposerTuto } from "./Tuto";

// Lot W3 : un projet arrive par un zip exporté (app de bureau, studio web, autre machine).
export function Importer({ rafraichir }: { rafraichir: () => void }) {
  const [erreur, setErreur] = useState("");
  const importer = async (f: File) => {
    setErreur("");
    try { const r = await api.importer(f); rafraichir(); location.hash = `#/${r.nom}`; } catch (e) { setErreur(message((e as Error).message)); }
  };
  return (
    <>
      <label className="bouton importer">
        <IconeEnvoi /> {tx().accueil.importer}
        <input type="file" accept=".zip,application/zip" className="visuellement-cache" onChange={(e) => { const f = e.target.files?.[0]; if (f) importer(f); e.target.value = ""; }} />
      </label>
      {erreur ? <p className="erreur" role="alert">{erreur}</p> : null}
    </>
  );
}

// Lanceur (lot 5.8) : un lien ou un brief, puis les départs possibles ; le détail se règle dans « Nouveau film ».
function Lanceur({ rafraichir }: { rafraichir: () => void }) {
  const t = tx().accueil;
  const [texte, setTexte] = useState("");
  const lien = /^https?:\/\/\S+$/.test(texte.trim());
  const aller = (source: string) => {
    const p = new URLSearchParams({ source });
    if (texte.trim()) p.set(lien ? "url" : "brief", texte.trim());
    location.hash = `#/nouveau?${p}`;
  };
  return (
    <form className="lanceur" onSubmit={(e) => { e.preventDefault(); aller(lien ? "site" : "brief"); }}>
      <label className="visuellement-cache" htmlFor="lanceur">{t.lanceurLibelle}</label>
      <input id="lanceur" placeholder={t.lanceurPlaceholder} value={texte} onChange={(e) => setTexte(e.target.value)} />
      <div className="departs">
        <button type="submit" className="principal">{lien ? t.etudierSite : texte.trim() ? t.partirBrief : t.nouveauFilm}</button>
        <button type="button" onClick={() => aller("site")}>{t.depuisSite}</button>
        <button type="button" onClick={() => aller("brief")}>{t.sansSite}</button>
        <button type="button" onClick={() => aller("marque")}>{t.depuisMarque}</button>
        <Importer rafraichir={rafraichir} />
      </div>
    </form>
  );
}

// `charge` : la liste des films est arrivée (l'accueil sans film ne s'affiche pas pendant le chargement).
export function Accueil({ films, rafraichir, lanceur, sansEntete, charge = true }: { films: Resume[]; rafraichir: () => void; lanceur?: boolean; sansEntete?: boolean; charge?: boolean }) {
  const t = tx();
  const [onglet, setOnglet] = useState<"recents" | "modeles">("recents");
  const [erreur, setErreur] = useState("");
  const agir = async (f: () => Promise<unknown>) => {
    setErreur("");
    try { await f(); rafraichir(); } catch (e) { setErreur(message((e as Error).message)); }
  };
  // Premier lancement (prise en main) : l'accueil explique d'abord le studio, le lanceur vient ensuite.
  const premier = !!lanceur && charge && films.length === 0;
  useEffect(() => { if (premier) { noterPremierLancement(); proposerTuto(); } }, [premier]);
  return (
    <div className={sansEntete ? undefined : "accueil"}>
      {premier ? <Bienvenue vedette={<ExempleVedette />} /> : null}
      {sansEntete ? null : lanceur ? (
        <>
          {premier ? <h2 className="titre-accueil second">{t.accueil.titre}</h2> : <h1 className="titre-accueil">{t.accueil.titre}</h1>}
          <Lanceur rafraichir={rafraichir} />
          <nav className="onglets-accueil" role="tablist">
            <button role="tab" aria-selected={onglet === "recents"} className={onglet === "recents" ? "actif" : ""} onClick={() => setOnglet("recents")}>{t.accueil.recents}</button>
            <a role="tab" href="#/films">{t.accueil.films}</a>
            <button role="tab" aria-selected={onglet === "modeles"} className={onglet === "modeles" ? "actif" : ""} onClick={() => setOnglet("modeles")}>{t.accueil.modeles}</button>
          </nav>
        </>
      ) : (
        <header className="barre-accueil">
          <h1>{t.commun.projets}</h1>
          <a className="bouton principal" href="#/nouveau"><IconePlus /> {t.accueil.nouveauFilm}</a>
        </header>
      )}
      {onglet === "modeles" ? <Modeles /> : null}
      {erreur ? <p className="erreur">{erreur}</p> : null}
      {onglet === "modeles" || premier || !charge ? null : films.length === 0 ? (
        <div className="vide-accueil">
          <h2>{t.accueil.premierTitre}</h2>
          <p>{t.accueil.premierTexte}</p>
          <a className="bouton principal" href="#/nouveau"><IconePlus /> {t.accueil.nouveauFilm}</a>
        </div>
      ) : (
        <ul className="galerie">
          {(lanceur ? films.slice(0, 8) : films).map((f) => (
            <li key={f.nom} className="carte-projet">
              <a href={`#/${f.nom}`} className="vignette" aria-label={t.accueil.ouvrir(f.titre)}>
                {f.miniature ? <img src={f.miniature} alt="" loading="lazy" /> : <span className="vignette-vide" />}
                {f.travail ? <span className="etat-travail">{travail(f.travail.type)}…</span> : null}
              </a>
              <div className="pied-carte">
                <a href={`#/${f.nom}`} className="titre-carte" translate="no">{f.titre}</a>
                <span className="meta">{t.accueil.etats[f.etat]} · {f.format} · {ilYa(f.modifie)}</span>
              </div>
              <div className="actions-carte">
                <button type="button" className="icone" title={t.commun.dupliquer} aria-label={t.commun.dupliquer} onClick={() => agir(() => api.dupliquer(f.nom))}><IconeCopie /></button>
                <button type="button" className="icone" title={t.commun.mettreCorbeille} aria-label={t.commun.mettreCorbeille}
                  onClick={() => { if (confirm(t.accueil.corbeilleConfirmer(f.titre))) agir(() => api.supprimer(f.nom)); }}>
                  <IconeCorbeille />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Modèles : le départ d'un film selon son usage, avec ses réglages proposés.
function Modeles() {
  const t = tx();
  const [modeles, setModeles] = useState<Record<string, Modele>>({});
  const [erreur, setErreur] = useState("");
  const charger = () => api.modeles().then(setModeles).catch(() => {});
  useEffect(() => { charger(); }, []);
  const supprimer = async (k: string, nom: string) => {
    if (!confirm(t.modelePerso.confirmer(nom))) return;
    setErreur("");
    try { await api.supprimerModele(k); } catch (e) { setErreur(message((e as Error).message)); }
    await charger();
  };
  return (
    <>
    {erreur ? <p className="erreur" role="alert">{erreur}</p> : null}
    <ul className="liste-fiches">
      {Object.entries(modeles).map(([k, m]) => (
        <li key={k} className="fiche">
          <a href={`#/nouveau?modele=${k}`} className="fiche-tete"><strong>{t.modeles[k]?.nom ?? m.nom}</strong></a>
          <p>{descriptionModele(k, m)}</p>
          <p className="aide">{t.commun.dureeModele(m.duree[0], m.duree[1])} · {m.format}{m.voix ? t.commun.voixOffMeta : ""}</p>
          {m.perso ? <button type="button" className="lien" aria-label={`${t.modelePerso.supprimer} ${m.nom}`} onClick={() => supprimer(k, m.nom)}>{t.modelePerso.supprimer}</button> : null}
        </li>
      ))}
    </ul>
    </>
  );
}
