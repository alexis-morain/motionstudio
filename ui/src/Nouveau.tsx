import { useEffect, useState } from "react";
import { api, type MarqueResume, type Modele, type Musique, type Voix } from "./api";
import { IconeRetour } from "./icones";
import { message, tx } from "./i18n";
import { useCapacites } from "./capacites";
import { departNouveau, reglagesDepart, type Source } from "./depart-nouveau";
import { estWeb, lireReglageSauvegarde } from "./web";
import { versionPublique } from "../../src/forfait/cle";
import { LIEN_REGLAGES_APP, SANS_SERVICE_ETUDE } from "../../src/libre";

const FORMATS = [
  { v: "16:9", l: "16:9", w: 32, h: 18 },
  { v: "4:5", l: "4:5", w: 20, h: 25 },
  { v: "1:1", l: "1:1", w: 22, h: 22 },
  { v: "9:16", l: "9:16", w: 16, h: 28 },
];

export function Segmente<T extends string>({ valeur, options, maj, nom }: { valeur: T; options: { v: T; l: string }[]; maj: (v: T) => void; nom: string }) {
  return (
    <div className="segmente" role="radiogroup" aria-label={nom}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={valeur === o.v} className={valeur === o.v ? "actif" : ""} onClick={() => maj(o.v)}>{o.l}</button>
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
  const [modeles, setModeles] = useState<Record<string, Modele>>({});
  const [modele, setModele] = useState(depart?.get("modele") ?? "lancement");
  const [format, setFormat] = useState(r0.format ?? "16:9");
  const [formatTouche, setFormatTouche] = useState(!!r0.format);
  const [maquettes, setMaquettes] = useState<"plat" | "3d">("plat");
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
  };

  const valeurVoix = voixChoisie;
  const voixFr = voix?.mac.filter((v) => v.langue === "fr_FR") ?? [];
  const autres = voix?.mac.filter((v) => v.langue !== "fr_FR") ?? [];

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
              ...(source === "site" ? { url: url.trim() } : source === "marque" ? { marque, titre: titre.trim() || undefined } : { sansSite: true, titre: titre.trim() || undefined }),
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
          <label className="champ"><span className="libelle">{t.brief}{source === "site" ? t.facultatif : ""}</span>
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
                <small>{tt.modeles[k]?.description ?? m.description}</small>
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
            <Segmente nom={t.appareils} valeur={maquettes} maj={setMaquettes} options={[{ v: "plat", l: t.aPlat }, { v: "3d", l: t.en3d }]} />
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
                {voixFr.length ? <optgroup label={t.voixMacFr}>{voixFr.map((v) => <option key={v.nom} value={`mac:${v.nom}`} translate="no">{v.nom}</option>)}</optgroup> : null}
                {voix?.elevenlabs.length ? <optgroup label="ElevenLabs">{voix.elevenlabs.map((v) => <option key={v.id} value={`elevenlabs:${v.id}`} translate="no">{v.nom}</option>)}</optgroup> : null}
                {autres.length ? <optgroup label={t.autresLangues}>{autres.map((v) => <option key={`${v.nom}${v.langue}`} value={`mac:${v.nom}`} translate="no">{v.nom} ({v.langue})</option>)}</optgroup> : null}
                {voix?.gratuite ? <option value="gratuite:defaut">{tt.audio.voixGratuite(true)}</option> : null}
              </select>
              <span className="aide-champ">{voix?.elevenlabs.length || estWeb() || versionPublique() ? "" : t.elevenlabsAide}</span>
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
