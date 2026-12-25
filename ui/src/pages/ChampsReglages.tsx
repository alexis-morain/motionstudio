// Champs modifiables de la page Réglages : voix par défaut, prononciations, plafonds de dépense, moteur de rendu, et les
// intégrations dont la clé se saisit dans la fenêtre de réglages de l'app. Chaque choix est enregistré tout de suite.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, type Reglages, type Voix } from "../api";
import { message, montant, tx } from "../i18n";
import { OptionsVoix } from "../OptionsVoix";
import { estWeb } from "../web";
import { versionPublique } from "../../../src/forfait/cle";
import { DEPOT_SOURCE, lienReglagesApp, type PanneauReglagesApp } from "../../../src/libre";
import type { Preferences } from "../../../src/preferences-commun";

export type Enregistrer = (changements: Record<string, unknown>) => Promise<boolean>;

/** Enregistre un changement et le reporte dans les réglages affichés ; `avis` dit le résultat, ou pourquoi c'est refusé. */
export function useEnregistrer(maj: (p: Preferences) => void): { enregistrer: Enregistrer; avis: { ton: "ok" | "erreur"; texte: string } | null } {
  const [avis, setAvis] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);
  useEffect(() => {
    if (avis?.ton !== "ok") return;
    const m = setTimeout(() => setAvis(null), 2500);
    return () => clearTimeout(m);
  }, [avis]);
  const enregistrer: Enregistrer = async (changements) => {
    try { maj(await api.preferences(changements)); setAvis({ ton: "ok", texte: tx().reglages.enregistre }); return true; } catch (e) { setAvis({ ton: "erreur", texte: message((e as Error).message) }); return false; }
  };
  return { enregistrer, avis };
}

/** L'app de bureau a une fenêtre pour les clés et les dossiers ; le studio lancé depuis les sources n'en a pas. */
export const dansApp = () => versionPublique() && !estWeb();
const BoutonApp = ({ panneau, children }: { panneau: PanneauReglagesApp; children: ReactNode }) =>
  <a className="bouton" href={lienReglagesApp(panneau)} target="_blank" rel="noreferrer">{children}</a>;

export function VoixParDefaut({ r, enregistrer }: { r: Reglages; enregistrer: Enregistrer }) {
  const t = tx().reglages;
  const [voix, setVoix] = useState<Voix | null>(null);
  useEffect(() => { api.listeVoix().then(setVoix).catch(() => setVoix({ mac: [], elevenlabs: [] })); }, []);
  const choisie = r.preferences?.voix, valeur = choisie ? `${choisie.moteur}:${choisie.voix}` : "";
  const connue = !valeur || !voix || valeur === "gratuite:defaut" || (choisie!.moteur === "mac" ? voix.mac.some((v) => v.nom === choisie!.voix) : voix.elevenlabs.some((v) => v.id === choisie!.voix));
  return (
    <label className="champ etroit">
      <span className="libelle">{t.voixDefaut}</span>
      <select value={valeur} disabled={!voix} onChange={(e) => {
        const [moteur, ...nom] = e.target.value.split(":");
        enregistrer({ voix: e.target.value ? { moteur, voix: nom.join(":") } : null });
      }}>
        <option value="">{t.voixAuto}</option>
        {connue ? null : <option value={valeur}>{tx().audio.indisponibleIci(choisie!.voix)}</option>}
        <OptionsVoix voix={voix} />
      </select>
      <span className="aide-champ">{t.voixDefautAide}</span>
    </label>
  );
}

export function Prononciations({ r, enregistrer }: { r: Reglages; enregistrer: Enregistrer }) {
  const t = tx().reglages;
  const [mot, setMot] = useState(""), [lecture, setLecture] = useState("");
  const miennes = r.preferences?.prononciations ?? [];
  const fournies = (r.prononciations ?? []).filter(([m]) => !miennes.some(([x]) => x.toLowerCase() === m.toLowerCase()));
  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    if (await enregistrer({ prononciations: [...miennes, [mot, lecture]] })) { setMot(""); setLecture(""); }
  };
  return (
    <>
      <h3>{t.prononciations}</h3>
      <p className="aide">{t.prononciationsAide}</p>
      <form className="ajout-prononciation" onSubmit={ajouter}>
        <label className="champ"><span className="libelle">{t.mot}</span><input value={mot} maxLength={80} placeholder="SaaS" onChange={(e) => setMot(e.target.value)} /></label>
        <label className="champ"><span className="libelle">{t.lecture}</span><input value={lecture} maxLength={200} placeholder="Sass" onChange={(e) => setLecture(e.target.value)} /></label>
        <button disabled={!mot.trim() || !lecture.trim()}>{t.ajouter}</button>
      </form>
      {miennes.length || fournies.length ? (
        <ul className="liste-simple" data-testid="prononciations">
          {miennes.map(([m, l]) => <li key={m}><span translate="no">{m} → {l}</span><button type="button" aria-label={t.retirerMot(m)} onClick={() => enregistrer({ prononciations: miennes.filter(([x]) => x !== m) })}>{t.retirer}</button></li>)}
          {fournies.map(([m, l]) => <li key={m}><span translate="no">{m} → {l}</span><span className="aide">{t.fournie}</span></li>)}
        </ul>
      ) : null}
    </>
  );
}

function Plafond({ poste, defaut, regle, enregistrer }: { poste: "modele" | "musique" | "images"; defaut: { max: number; devise: string }; regle?: number; enregistrer: Enregistrer }) {
  const t = tx().reglages;
  const [v, setV] = useState(regle === undefined ? "" : String(regle));
  useEffect(() => { setV(regle === undefined ? "" : String(regle)); }, [regle]);
  const garder = () => {
    const n = v.trim() === "" ? null : Number(v.replace(",", "."));
    if (n === (regle ?? null)) return;
    enregistrer({ plafonds: { [poste]: n } }).then((ok) => { if (!ok) setV(regle === undefined ? "" : String(regle)); });
  };
  return (
    <label className="champ">
      <span className="libelle">{t.plafondDe[poste]} ({defaut.devise === "EUR" ? "€" : "$"})</span>
      <input type="number" min={0} max={1000} step="any" inputMode="decimal" value={v} placeholder={String(defaut.max)} onChange={(e) => setV(e.target.value)} onBlur={garder} onKeyDown={(e) => { if (e.key === "Enter") garder(); }} />
      <span className="aide-champ">{regle === 0 ? t.sansPlafond : t.plafondDefaut(montant(defaut.max, defaut.devise))}</span>
    </label>
  );
}

export function Plafonds({ r, enregistrer }: { r: Reglages; enregistrer: Enregistrer }) {
  const t = tx().reglages;
  // Studio web : la musique générée passe par le service, qui a ses propres plafonds.
  const postes = (["modele", "images", "musique"] as const).filter((p) => r.plafonds[p] && !(estWeb() && p === "musique"));
  return (
    <>
      <h3>{t.plafondsTitre}</h3>
      <p className="aide">{t.plafondsAide}</p>
      <div className="champs-plafonds">{postes.map((p) => <Plafond key={p} poste={p} defaut={r.plafonds[p]} regle={r.preferences?.plafonds?.[p]} enregistrer={enregistrer} />)}</div>
    </>
  );
}

export function MoteurDeRendu({ r, enregistrer }: { r: Reglages; enregistrer: Enregistrer }) {
  const t = tx().reglages;
  return (
    <label className="champ etroit">
      <span className="libelle">{t.rendu}</span>
      <select value={r.preferences?.rendu ?? ""} onChange={(e) => enregistrer({ rendu: e.target.value || null })}>
        <option value="">{t.renduAuto}</option>
        <option value="web">{t.renduWeb}</option>
        <option value="serveur">{t.renduServeur}</option>
      </select>
      <span className="aide-champ">{t.renduAide}</span>
    </label>
  );
}

// L'app refuse toute permission à sa fenêtre, presse-papiers compris : repli sur la copie d'une sélection.
async function copierTexte(texte: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texte); return true; } catch { /* repli */ }
  const zone = Object.assign(document.createElement("textarea"), { value: texte });
  document.body.append(zone);
  zone.select();
  const ok = document.execCommand("copy");
  zone.remove();
  return ok;
}

function Integration({ titre, etat, pret, facultatif, children }: { titre: string; etat: string; pret: boolean; facultatif?: boolean; children?: ReactNode }) {
  return (
    <li>
      <div><strong>{titre}</strong><p className="aide">{etat}</p></div>
      <div className="rangee">{pret ? <span className="etiquette-ok">{tx().reglages.pret}</span> : facultatif ? <span className="aide">{tx().reglages.facultatif}</span> : <span className="etiquette-attente">{tx().reglages.aRegler}</span>}{children}</div>
    </li>
  );
}

export function Integrations({ r }: { r: Reglages }) {
  const t = tx().reglages, i = t.integrations, app = dansApp();
  const [copie, setCopie] = useState(false);
  const bouton = (panneau: PanneauReglagesApp, texte: string) => (app ? <BoutonApp panneau={panneau}>{texte}</BoutonApp> : null);
  const c = r.claude;
  return (
    <>
      {app ? null : <p>{i.depuisSources} <a href={`${DEPOT_SOURCE}/releases/latest`} target="_blank" rel="noopener">{i.telechargerApp}</a></p>}
      <ul className="liste-integrations">
        <Integration titre={i.modele} pret={c.pret} etat={t.modeleActif(c.branche, c.fournisseur ?? "", c.modeles?.standard ?? "", c.modeles?.fort ?? "", c.pret)}>{bouton("modele", i.changer)}</Integration>
        <Integration titre="ElevenLabs" facultatif pret={r.elevenlabs} etat={r.elevenlabs ? i.elevenlabsPret : i.elevenlabsAide}>{bouton("elevenlabs", r.elevenlabs ? i.changer : i.ajouterCle)}</Integration>
        <Integration titre={i.whisper} facultatif pret={!!r.outils.whisper} etat={i.whisperAide}>{bouton("whisper", i.ouvrir)}</Integration>
        <Integration titre={i.service} facultatif pret={r.service} etat={i.serviceAide}>{bouton("service", i.ouvrir)}</Integration>
      </ul>
      <h3>{i.assistant}</h3>
      <p>{i.assistantAide}</p>
      <div className="commande"><code translate="no">{r.mcp}</code>
        <button type="button" onClick={async () => { if (await copierTexte(r.mcp)) { setCopie(true); setTimeout(() => setCopie(false), 2000); } }}>{copie ? i.copie : i.copier}</button></div>
      <p className="aide">{i.assistantSuite}</p>
    </>
  );
}

export const DossierDesFilms = () => (dansApp() ? <p className="suite-liste"><BoutonApp panneau="films">{tx().reglages.changerDossier}</BoutonApp></p> : null);
export const AjouterElevenLabs = ({ cle }: { cle: boolean }) => {
  const i = tx().reglages.integrations;
  return <p>{cle ? i.elevenlabsPret : i.elevenlabsAide} {dansApp() ? <a href={lienReglagesApp("elevenlabs")} target="_blank" rel="noreferrer">{cle ? i.changer : i.ajouterCle}</a> : null}</p>;
};
