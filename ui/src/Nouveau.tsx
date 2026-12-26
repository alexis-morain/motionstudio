import { useEffect, useState } from "react";
import { api, type MarqueResume, type Modele, type Musique, type Voix } from "./api";
import { IconeRetour } from "./icones";
import { message, tx } from "./i18n";
import { OptionsVoix } from "./OptionsVoix";
import { useCapacites } from "./capacites";
import { departNouveau, reglagesDepart, type Source } from "./depart-nouveau";
import { estWeb, lireReglageSauvegarde } from "./web";
import { versionPublique } from "../../src/forfait/cle";
import { ARTICLE_MAX } from "../../src/etude/article";
import { LIEN_REGLAGES_APP, SANS_SERVICE_ETUDE } from "../../src/libre";

const FORMATS = [
  { v: "16:9", l: "16:9", w: 32, h: 18 },
  { v: "4:5", l: "4:5", w: 20, h: 25 },
  { v: "1:1", l: "1:1", w: 22, h: 22 },
  { v: "9:16", l: "9:16", w: 16, h: 28 },
];

/** Phrase d'un modèle : celle du studio, ou ce que reprend un modèle personnel (lot C3). */
export const descriptionModele = (cle: string, m: Modele) => (m.perso ? tx().modelePerso.description(m.scenes ?? 0, m.maquettes === "3d") : tx().modeles[cle]?.description ?? m.description);

export function Segmente<T extends string>({ valeur, options, maj, nom, desactive }: { desactive?: boolean; valeur: T; options: { v: T; l: string }[]; maj: (v: T) => void; nom: string }) {
  return (
    <div className="segmente" role="radiogroup" aria-label={nom}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={valeur === o.v} className={valeur === o.v ? "actif" : ""} disabled={desactive} onClick={() => maj(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

// `depart` : valeurs posées par le lanceur de l'accueil ou une page (source, url, brief, marque, modèle).
export function Nouveau({ cree, depart }: { cree: (nom: string) => void; depart?: URLSearchParams }) {
  const tt = tx();
  const t = tt.nouveau;
  // Studio web sans service : l'étude d'une adresse n'existe pas (elle se fait dans l'app de bureau), on part d'un brief.
  const etudePossible = !estWeb() || !!lireReglageSauvegarde();
  const d0 = departNouveau(depart, etudePossible);
  const r0 = reglagesDepart(depart); // galerie d'exemples : format, durée, voix, brief guidé
  const [source, setSource] = useState<Source>(d0.source);
  const [url, setUrl] = useState(d0.url);
  const [titre, setTitre] = useState("");
  const [brief, setBrief] = useState(d0.brief);
  const [article, setArticle] = useState({ nom: "", texte: "" });
  const [lecture, setLecture] = useState<{ ton: "aide" | "erreur"; texte: string } | null>(null);
  const [modeles, setModeles] = useState<Record<string, Modele>>({});
  const [modele, setModele] = useState(depart?.get("modele") ?? "lancement");
  const [format, setFormat] = useState(r0.format ?? "16:9");
  const [formatTouche, setFormatTouche] = useState(!!r0.format);
  const [maquettes, setMaquettes] = useState<"plat" | "3d">("plat");
  const [maquettesTouchees, setMaquettesTouchees] = useState(false);
  const [duree, setDuree] = useState(r0.duree ?? "auto");
  const [marques, setMarques] = useState<MarqueResume[]>([]);
  const [marque, setMarque] = useState("");
  const [guide, setGuide] = useState(!!r0.guide);
  const [champs, setChamps] = useState(r0.guide ?? { histoire: "", rythme: "", look: "", fin: "" });
  const [voix, setVoix] = useState<Voix | null>(null);
  const [avecVoix, setAvecVoix] = useState(!!r0.voix);
  const [voixChoisie, setVoixChoisie] = useState(r0.voix ?? "mac:Thomas");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const capacites = useCapacites();

  useEffect(() => {
    api.modeles().then((m) => {
      setModeles(m);
      // Modèle posé par l'adresse (accueil, galerie) : son format et sa voix off, sauf réglage explicite.
      const voulu = m[depart?.get("modele") ?? ""];
      if (voulu && !r0.format) setFormat(voulu.format);
      if (voulu && !r0.voix) setAvecVoix(voulu.voix);
      if (voulu) setMaquettes(voulu.maquettes ?? "plat");
    }).catch(() => {});
    // Voix par défaut de la plateforme (Windows : la voix gratuite, `say` n'y existe pas), tant que rien n'est choisi.
    api.listeVoix().then((v) => { setVoix(v); if (v.defaut) setVoixChoisie((c) => (c === "mac:Thomas" ? `${v.defaut!.moteur}:${v.defaut!.voix}` : c)); }).catch(() => {});
    api.marques().then((m) => { setMarques(m); const voulue = depart?.get("marque"); setMarque(voulue && m.some((x) => x.slug === voulue) ? voulue : m[0]?.slug ?? ""); }).catch(() => {});
  }, []);

  // Le modèle propose son format et la voix off, tant que l’utilisateur n’a pas choisi lui-même.
  const choisirModele = (m: string) => {
    setModele(m);
    if (!formatTouche && modeles[m]) setFormat(modeles[m].format);
    if (modeles[m]) setAvecVoix(modeles[m].voix);
    if (!maquettesTouchees) setMaquettes(modeles[m]?.maquettes ?? "plat");
  };

  const lireFichier = async (f: File | undefined) => {
    if (!f) return;
    setLecture({ ton: "aide", texte: t.lecturePdf });
    try {
      const r = await (await import("./lire-pdf")).lireFichierTexte(f);
      setArticle({ nom: f.name, texte: r.texte });
      if (!titre.trim()) setTitre(f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 60).replace(/^./, (c) => c.toUpperCase()));
      setLecture({ ton: "aide", texte: r.coupe ? t.articleCoupe(f.name) : t.articleLu(f.name, r.pages) });
    } catch (e) { setLecture({ ton: "erreur", texte: message((e as Error).message) }); }
  };

  const valeurVoix = voixChoisie;

  return (
    <div className="nouveau-page">
      <header className="barre-accueil">
        <a href="#/" className="retour"><IconeRetour /> {tt.commun.projets}</a>
      </header>
      <form
        className="formulaire-nouveau"
        onSubmit={async (e) => {
          e.preventDefault();
          setEnvoi(true);
          setErreur("");
          try {
            const [moteur, ...nom] = voixChoisie.split(":");
            const { nom: n } = await api.creer({
              ...(source === "site" ? { url: url.trim() } : source === "marque" ? { marque, titre: titre.trim() || undefined } : { sansSite: true, titre: titre.trim() || undefined, ...(source === "article" ? { article } : {}) }),
              brief: brief.trim(), modele, format, maquettes, duree: duree === "auto" ? "auto" : Number(duree), ...(guide ? { briefGuide: champs } : {}),
              voixOff: avecVoix ? { moteur, voix: nom.join(":") } : null,
            });
            cree(n);
          } catch (x) {
            setErreur(message((x as Error).message));
            setEnvoi(false);
          }
        }}
      >
        <h1>{t.titre}</h1>
        {capacites && !capacites.claudePret ? <SansClaude /> : null}

        <section className="etape" data-visite="depart">
          <h2>{t.depart}</h2>
          <div className="choix-source">
            <button type="button" className={source === "site" ? "actif" : ""} aria-pressed={source === "site"} onClick={() => setSource("site")}>
              <span><strong>{t.unSite}</strong><small>{etudePossible ? t.unSiteAide : t.unSiteSansService}</small></span>
            </button>
            <button type="button" className={source === "brief" ? "actif" : ""} aria-pressed={source === "brief"} onClick={() => setSource("brief")}>
              <span><strong>{t.unBrief}</strong><small>{t.unBriefAide}</small></span>
            </button>
            <button type="button" className={source === "article" ? "actif" : ""} aria-pressed={source === "article"} onClick={() => setSource("article")}>
              <span><strong>{t.unArticle}</strong><small>{t.unArticleAide}</small></span>
            </button>
            {marques.length ? (
              <button type="button" className={source === "marque" ? "actif" : ""} aria-pressed={source === "marque"} onClick={() => setSource("marque")}>
                <span><strong>{t.uneMarque}</strong><small>{t.uneMarqueAide}</small></span>
              </button>
            ) : null}
          </div>
          {source === "marque" ? (
            <label className="champ"><span className="libelle">{t.marque}</span>
              <select value={marque} onChange={(e) => setMarque(e.target.value)}>
                {marques.map((m) => <option key={m.slug} value={m.slug}>{m.nom}{m.faits ? t.faitsValides(m.faits) : ""}</option>)}
              </select>
            </label>
          ) : source === "site" && !etudePossible ? (
            <p className="bandeau-sans-claude" role="status">{message(SANS_SERVICE_ETUDE)}</p>
          ) : source === "site" ? (
            <label className="champ"><span className="libelle">{t.adresse}</span>
              <input type="url" required placeholder={t.adressePlaceholder} value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
          ) : (
            <label className="champ"><span className="libelle">{t.nomProjet}</span>
              <input required placeholder={t.nomPlaceholder} value={titre} onChange={(e) => setTitre(e.target.value)} />
            </label>
          )}
          {source === "article" ? (
            <div className="article-source">
              <label className="champ"><span className="libelle">{t.article}</span>
                <textarea rows={9} required minLength={40} maxLength={ARTICLE_MAX} placeholder={t.articlePlaceholder} value={article.texte} onChange={(e) => setArticle({ nom: e.target.value.trim() ? article.nom : "", texte: e.target.value })} />
              </label>
              <label className="bouton importer">{t.choisirPdf}
                <input type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" className="visuellement-cache" onChange={(e) => { void lireFichier(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {lecture ? <p className={lecture.ton} role="status">{lecture.texte}</p> : null}
            </div>
          ) : null}
          <label className="champ"><span className="libelle">{t.brief}{source === "site" || source === "article" ? t.facultatif : ""}</span>
            <textarea rows={3} required={source === "brief" && !guide} placeholder={t.briefPlaceholder} value={brief} onChange={(e) => setBrief(e.target.value)} />
          </label>
          <label className="interrupteur">
            <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} />
            <span>{t.guide}</span>
          </label>
          {guide ? (
            <div className="brief-guide">
              {t.champsGuide.map(([k, l, p]) => (
                <label key={k} className="champ"><span className="libelle">{l}</span>
                  <textarea rows={2} maxLength={800} placeholder={p} value={champs[k]} onChange={(e) => setChamps({ ...champs, [k]: e.target.value })} />
                </label>
              ))}
            </div>
          ) : null}
        </section>

        <section className="etape" data-visite="modele">
          <h2>{t.modele}</h2>
          <div className="modeles" role="radiogroup" aria-label={t.modele}>
            {Object.entries(modeles).map(([k, m]) => (
              <button key={k} type="button" role="radio" aria-checked={modele === k} className={modele === k ? "actif" : ""} onClick={() => choisirModele(k)}>
                <strong>{tt.modeles[k]?.nom ?? m.nom}</strong>
                <small>{descriptionModele(k, m)}</small>
                <span className="meta">{tt.commun.dureeModele(m.duree[0], m.duree[1])} · {m.format}{m.voix ? tt.commun.voixOffMeta : ""}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="etape" data-visite="duree">
          <h2>{tt.commun.duree}</h2>
          <Segmente nom={tt.commun.duree} valeur={duree} maj={setDuree}
            options={[{ v: "auto", l: t.auto }, ...["15", "30", "45", "60", "90", "120"].map((v) => ({ v, l: t.dureeLibelle(v) }))]} />
          <p className="aide">{duree === "auto" ? t.dureeAuto(modeles[modele]?.duree[0] ?? 20, modeles[modele]?.duree[1] ?? 30) : t.dureeChoisie}</p>
        </section>

        <section className="etape deux-colonnes">
          <div>
            <h2>{tt.commun.format}</h2>
            <div className="formats" role="radiogroup" aria-label={tt.commun.format}>
              {FORMATS.map((f) => (
                <button key={f.v} type="button" role="radio" aria-checked={format === f.v} className={format === f.v ? "actif" : ""} onClick={() => { setFormat(f.v); setFormatTouche(true); }}>
                  <span className="ratio" style={{ width: f.w, height: f.h }} />
                  <strong>{f.l}</strong>
                  <small>{t.formats[f.v]}</small>
                </button>
              ))}
            </div>
          </div>
          <div>
            <h2>{t.appareils}</h2>
            <Segmente nom={t.appareils} valeur={maquettes} maj={(v) => { setMaquettes(v); setMaquettesTouchees(true); }} options={[{ v: "plat", l: t.aPlat }, { v: "3d", l: t.en3d }]} />
            <p className="aide">{t.appareilsAide}</p>
          </div>
        </section>

        <section className="etape">
          <h2>{t.voixOff}</h2>
          <label className="interrupteur">
            <input type="checkbox" checked={avecVoix} onChange={(e) => setAvecVoix(e.target.checked)} />
            <span>{t.voixOffAide}</span>
          </label>
          {avecVoix ? (
            <label className="champ etroit"><span className="libelle">{tt.commun.voix}</span>
              <select value={voixChoisie} onChange={(e) => setVoixChoisie(e.target.value)}>
                {!voix ? <option value={valeurVoix}>{t.chargementVoix}</option> : null}
                <OptionsVoix voix={voix} />
              </select>
              <span className="aide-champ">{voix && !voix.elevenlabs.length && !estWeb() ? <a href="#/reglages/integrations">{t.elevenlabsAide}</a> : <a href="#/reglages/voix">{t.voixDefautLien}</a>}</span>
            </label>
          ) : null}
        </section>

        <footer className="pied-formulaire">
          {erreur ? <p className="erreur">{erreur}</p> : null}
          <button className="principal grand" data-visite="creer" disabled={envoi || (source === "marque" && !marque) || (source === "site" && !etudePossible)}>{envoi ? t.creation : source === "site" ? t.etudierEtEcrire : t.creer}</button>
        </footer>
      </form>
    </div>
  );
}

export type { Musique };

// Premier usage : aucun Claude utilisable. Dit tout de suite, là où l'on crée un film, avec le lien direct vers le réglage.
function SansClaude() {
  const t = tx().nouveau.sansClaude;
  const web = estWeb(), app = versionPublique() && !web;
  return (
    <p className="bandeau-sans-claude" role="status">
      <strong>{t.texte}</strong> {t.aide(app, web)}{" "}
      {web ? <a href="#/reglages/claude">{t.lienWeb}</a>
        : app ? <a href={LIEN_REGLAGES_APP} target="_blank" rel="noreferrer">{t.lienApp}</a>
          : <a href="#/reglages/integrations">{t.lienSources}</a>}
    </p>
  );
}
