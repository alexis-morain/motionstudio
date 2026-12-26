// Kits de marque (lot 5.1) : la liste, une fiche modifiable (ton, faits validés), une nouvelle marque depuis un site.
// Nom, ton et faits d'une marque sont du contenu (translate="no") : ils restent dans la langue où ils ont été écrits.
import { useEffect, useState } from "react";
import { api, type MarqueComplete, type MarqueResume } from "../api";
import { message, tx } from "../i18n";

export function Marques({ slug }: { slug?: string }) {
  return slug ? <FicheMarque slug={slug} /> : <ListeMarques />;
}

function ListeMarques() {
  const t = tx();
  const [marques, setMarques] = useState<MarqueResume[] | null>(null);
  const [url, setUrl] = useState("");
  const [nom, setNom] = useState("");
  const [texte, setTexte] = useState("");
  const [enEtude, setEnEtude] = useState<{ url: string; nom: string } | null>(null);
  const charger = () => api.marques().then(setMarques).catch((e) => setTexte(message(e.message)));
  useEffect(() => { void charger(); }, []);
  // Étude suivie jusqu'au bout : la marque apparaît d'elle-même, un échec est dit.
  useEffect(() => {
    if (!enEtude) return;
    const id = setInterval(() => {
      api.etatMarque(enEtude.nom).then(({ enCours, ok }) => {
        if (enCours) return;
        setEnEtude(null);
        setTexte(ok ? t.marques.prete(enEtude.nom) : t.marques.echec(enEtude.url));
        void charger();
      }).catch(() => undefined);
    }, 1500);
    return () => clearInterval(id);
  }, [enEtude]);
  const lancer = async () => {
    const x = { url: url.trim(), nom: nom.trim() };
    try { await api.marqueDepuisSite(x.url, x.nom); setTexte(t.marques.etudeLancee(x.url, x.nom)); setEnEtude(x); } catch (e) { setTexte(message((e as Error).message)); }
  };
  return (
    <div className="page">
      <header className="barre-accueil"><h1>{t.marques.titre}</h1></header>
      <form className="rangee lanceur-marque" onSubmit={(e) => { e.preventDefault(); void lancer(); }}>
        <input type="url" required placeholder={t.marques.sitePlaceholder} aria-label={t.marques.siteAria} value={url} onChange={(e) => setUrl(e.target.value)} />
        <input required pattern="[a-z0-9\-]+" placeholder={t.marques.nomPlaceholder} aria-label={t.marques.nomAria} value={nom} onChange={(e) => setNom(e.target.value.toLowerCase())} />
        <button className="principal" disabled={!!enEtude}>{t.marques.nouvelle}</button>
      </form>
      {texte ? <p className="aide" role="status">{texte}</p> : null}
      {marques && !marques.length ? <p className="vide-page">{t.marques.vide}</p> : null}
      <ul className="liste-fiches">
        {marques?.map((m) => (
          <li key={m.slug} className="fiche">
            <a href={`#/marques/${m.slug}`} className="fiche-tete">
              <span className="nuancier" aria-hidden="true"><span style={{ background: m.fond }} /><span style={{ background: m.accent }} /></span>
              <strong translate="no">{m.nom}</strong>
            </a>
            <p className="aide">{m.ton ? <span translate="no">{m.ton}</span> : t.marques.tonAPreciser} · {t.marques.faits(m.faits)}</p>
            <a className="lien" href={`#/nouveau?marque=${m.slug}`}>{t.marques.faireFilmAvec}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FicheMarque({ slug }: { slug: string }) {
  const t = tx();
  const [m, setM] = useState<MarqueComplete | null>(null);
  const [ton, setTon] = useState("");
  const [nom, setNom] = useState("");
  const [fait, setFait] = useState({ texte: "", source: "" });
  const [texte, setTexte] = useState("");
  useEffect(() => { api.marque(slug).then((x) => { setM(x); setTon(x.ton ?? ""); setNom(x.nom); }).catch((e) => setTexte(message(e.message))); }, [slug]);
  if (!m) return <div className="page"><p>{texte || t.commun.chargement}</p></div>;
  const enregistrer = (corps: Partial<MarqueComplete>) => api.majMarque(slug, corps).then((x) => { setM(x); setTexte(t.commun.enregistreOk); }).catch((e) => setTexte(message(e.message)));
  return (
    <div className="page">
      <header className="barre-accueil"><h1 translate="no">{m.nom}</h1><a className="bouton principal" href={`#/nouveau?marque=${slug}`}>{t.marques.faireFilm}</a></header>
      <a href="#/marques" className="retour">{t.marques.toutes}</a>
      <section className="etape">
        <h2>{t.marques.nom}</h2>
        <form className="rangee" onSubmit={(e) => { e.preventDefault(); void enregistrer({ nom: nom.trim() }); }}><input required maxLength={60} value={nom} aria-label={t.marques.nom} onChange={(e) => setNom(e.target.value)} />
          <button>{t.commun.enregistrer}</button></form>
      </section>
      <section className="etape">
        <h2>{t.marques.charte}</h2>
        <div className="nuancier grand" aria-label={t.marques.couleurs}>
          {[...new Set([m.charte.fond, m.charte.texte, m.charte.accent, ...(m.charte.palette ?? [])].map((c) => c.toLowerCase()))].map((c, i) => <span key={i} style={{ background: c }} title={c} />)}
        </div>
      </section>
      <section className="etape">
        <h2>{t.marques.ton}</h2>
        <div className="rangee"><input value={ton} aria-label={t.marques.tonAria} placeholder={t.marques.tonPlaceholder} onChange={(e) => setTon(e.target.value)} />
          <button type="button" onClick={() => enregistrer({ ton })}>{t.commun.enregistrer}</button></div>
      </section>
      <section className="etape">
        <h2>{t.marques.faitsValides}</h2>
        <p className="aide">{t.marques.faitsAide}</p>
        <ul className="faits">{m.faits.map((f, i) => (
          <li key={i}><span translate="no">{f.texte}</span><span className="aide" translate="no">{f.source} · {f.date}</span>
            <button type="button" className="lien" onClick={() => enregistrer({ faits: m.faits.filter((_, k) => k !== i) })}>{t.commun.retirer}</button></li>
        ))}</ul>
        <form className="rangee" onSubmit={(e) => { e.preventDefault(); enregistrer({ faits: [...m.faits, { texte: fait.texte.trim(), source: fait.source.trim() || t.marques.sourceDefaut, date: new Date().toISOString().slice(0, 10) }] }); setFait({ texte: "", source: "" }); }}>
          <input required placeholder={t.marques.faitPlaceholder} aria-label={t.marques.faitAria} value={fait.texte} onChange={(e) => setFait({ ...fait, texte: e.target.value })} />
          <input placeholder={t.marques.sourcePlaceholder} aria-label={t.marques.sourceAria} value={fait.source} onChange={(e) => setFait({ ...fait, source: e.target.value })} />
          <button>{t.commun.ajouter}</button>
        </form>
      </section>
      {texte ? <p className="aide" role="status">{texte}</p> : null}
    </div>
  );
}
