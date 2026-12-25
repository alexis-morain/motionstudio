// Réglages en sections, avec recherche : général (dont la langue de l'interface), voix, génération, intégrations, coûts,
// stockage, à propos.
import { useEffect, useState, type ReactElement } from "react";
import { api, type Couts, type Reglages as TReglages } from "../api";
import { langue, message, montant, poserReglageLangue, reglageLangue, tx, type ReglageLangue } from "../i18n";
import { estWeb } from "../web";
import { ReglagesClaudeWeb, ReglagesServiceWeb } from "./ClaudeWeb";
import { ta } from "../i18n/aide";
import { AjouterElevenLabs, DossierDesFilms, Integrations, MoteurDeRendu, Plafonds, Prononciations, useEnregistrer, VoixParDefaut, type Enregistrer } from "./ChampsReglages";
import { DEPOT_SOURCE, LICENCE } from "../../../src/libre";

// Studio web : une section Claude (clé du visiteur) et une section Service (facultatif, pour qui héberge le sien).
const sections = () => (estWeb() ? ["general", "claude", "service", "voix", "generation", "couts", "stockage", "a-propos"] : ["general", "voix", "generation", "integrations", "couts", "stockage", "a-propos"]);
const somme = (t: Record<string, number>) => Object.entries(t).map(([d, v]) => montant(v, d)).join(" + ") || "0";

// Langue de l'interface : gardée dans ce navigateur, appliquée tout de suite ; notée aussi dans les préférences pour les
// menus et la fenêtre de réglages de l'app.
function ChoixLangue({ enregistrer }: { enregistrer: Enregistrer }) {
  const t = tx().reglages;
  const [r, setR] = useState<ReglageLangue>(reglageLangue());
  return (
    <label className="champ etroit">
      <span className="libelle">{t.langue}</span>
      <select value={r} lang={langue()} onChange={(e) => { const v = e.target.value as ReglageLangue; setR(v); enregistrer({ langue: v === "auto" ? null : v }); poserReglageLangue(v); }}>
        <option value="auto">{t.langueAuto}</option>
        <option value="fr" lang="fr">Français</option>
        <option value="en" lang="en">English</option>
      </select>
      <span className="aide-champ">{t.langueAide}</span>
    </label>
  );
}

export function Reglages({ section: demandee = "general" }: { section?: string }) {
  const t = tx();
  // Une section absente ici (« integrations » sur le web) retombe sur Général, même par une adresse tapée.
  const section = sections().includes(demandee) ? demandee : "general";
  const [r, setR] = useState<TReglages | null>(null);
  const [c, setC] = useState<Couts | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { api.reglages().then(setR).catch(() => {}); api.couts().then(setC).catch(() => {}); }, []);
  const { enregistrer, avis } = useEnregistrer((preferences) => setR((x) => (x ? { ...x, preferences } : x)));
  const outil = (k: string) => <li key={k}><span>{t.reglages.outils[k]}</span><span className={r?.outils[k] ? "etiquette-ok" : "etiquette-attente"}>{r?.outils[k] ? t.reglages.installe : t.reglages.absent}</span></li>;
  const contenu: Record<string, ReactElement> = {
    general: <><p>{t.reglages.general}</p><ChoixLangue enregistrer={enregistrer} /></>,
    ...(estWeb() ? { claude: <ReglagesClaudeWeb />, service: <ReglagesServiceWeb /> } : {}),
    // Web : seulement ce qui est vrai dans le navigateur. App et studio local : les voix du Mac sur un Mac, et ElevenLabs ;
    // treg, outil privé de l'auteur, seulement s'il est présent.
    voix: <>
      {r ? <VoixParDefaut r={r} enregistrer={enregistrer} /> : null}
      {estWeb() ? <p>{t.reglages.voixWeb}</p> : <>
        {navigator.userAgent.includes("Mac") ? <p>{t.reglages.voixMac}</p> : null}
        {r ? <AjouterElevenLabs cle={r.elevenlabs} /> : null}</>}
      {r ? <Prononciations r={r} enregistrer={enregistrer} /> : null}</>,
    generation: estWeb() ? <p>{t.reglages.generationWeb}</p> : r ? <>
      <p role="status" data-testid="modele-actif">{t.reglages.modeleActif(r.claude.branche, r.claude.fournisseur ?? "", r.claude.modeles?.standard ?? "", r.claude.modeles?.fort ?? "", r.claude.pret)} <a href="#/reglages/integrations">{t.reglages.modeleChanger}</a></p>
      <MoteurDeRendu r={r} enregistrer={enregistrer} />
      <ul className="liste-simple">{["claude", "treg", "whisper", "ffmpeg", "ytdlp", "clics"].filter((k) => k !== "treg" || r.outils.treg).map(outil)}</ul></> : <p>{t.commun.chargement}</p>,
    integrations: r ? <Integrations r={r} /> : <p>{t.commun.chargement}</p>,
    couts: <>{r ? <Plafonds r={r} enregistrer={enregistrer} /> : null}{c ? <>
      <h3>{t.reglages.parMois}</h3><ul className="liste-simple">{c.mois.map((m) => <li key={m.mois}><span>{m.mois}</span><span>{somme(m.total)}{m.coutInconnu ? <span className="aide">{t.reglages.coutInconnu}</span> : null}</span></li>)}</ul>
      <h3>{t.reglages.parFilm}</h3><ul className="liste-simple">{c.films.map((f) => <li key={f.film}><a href={`#/${f.film}`} translate="no">{f.film}</a><span>{somme(f.total)}{f.coutInconnu ? <span className="aide">{t.reglages.coutInconnu}</span> : null}{f.claude ? <span className="aide">{t.reglages.claudeIndicatif(somme(f.claude))}</span> : null}</span></li>)}</ul>
      {c.films.some((f) => f.claude) ? <p className="aide">{t.reglages.claudeAide}</p> : null}
      {!c.films.length ? <p className="aide">{t.reglages.aucuneDepense}</p> : null}</> : <p>{t.commun.chargement}</p>}</>,
    stockage: <><ul className="liste-simple">{Object.entries(r?.dossiers ?? {}).map(([k, d]) => <li key={k}><span>{t.reglages.dossiers[k] ?? k}</span><code>{message(d)}</code></li>)}</ul><DossierDesFilms /></>,
    "a-propos": <>
      <p>{t.reglages.aPropos.version(r?.version || t.reglages.inconnue)}</p>
      <p>{t.reglages.aPropos.licence(LICENCE)}</p>
      <p>{t.reglages.aPropos.source} <a href={DEPOT_SOURCE} target="_blank" rel="noopener">{DEPOT_SOURCE}</a></p>
      <p className="aide">{t.reglages.aPropos.remotion}</p>
      <p><a className="bouton" href="#/credits">{ta().credits.lien}</a></p></>,
  };
  const visibles = sections().filter((k) => !q || (t.reglages.sections[k] ?? t.claudeWeb.section).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page reglages">
      <header className="barre-accueil"><h1>{t.reglages.titre}</h1></header>
      <div className="reglages-grille">
        <nav aria-label={t.reglages.sectionsAria}>
          <input type="search" placeholder={t.reglages.rechercher} aria-label={t.reglages.rechercherAria} value={q} onChange={(e) => setQ(e.target.value)} />
          <ul>{visibles.map((k) => <li key={k}><a href={`#/reglages/${k}`} aria-current={section === k ? "page" : undefined}>{t.reglages.sections[k] ?? t.claudeWeb.section}</a></li>)}</ul>
        </nav>
        <section className="section-reglages"><h2>{section === "claude" && estWeb() ? t.claudeWeb.section : t.reglages.sections[section] ?? t.reglages.sections.general}</h2>{contenu[section] ?? contenu.general}
          {avis ? <p className={`bandeau avis-reglages ${avis.ton}`} role={avis.ton === "erreur" ? "alert" : "status"}>{avis.texte}</p> : null}</section>
      </div>
    </div>
  );
}
