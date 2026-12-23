// Réglages du studio web : le modèle (un fournisseur du catalogue appelable d'une page, sa clé gardée dans ce navigateur,
// protégée contre la copie du profil, plan 11.5, et ses modèles) et, à part, un service facultatif (celui qu'on héberge soi-même : sauvegarde, partage, étude en ligne, médias
// générés). La clé ne s'affiche jamais une fois enregistrée, et ne part qu'à l'origine de son fournisseur. Aucun compte n'est nécessaire.
import { useEffect, useState } from "react";
import { coffreDe, poserReglageFournisseur, reglageDuFournisseur, reglageFournisseur } from "../claude-web";
import { fournisseurDe } from "../../../src/claude/fournisseurs";
import { testerFournisseur } from "../../../src/claude/fournisseur-commun";
import { fournisseursWeb, modelesDuFournisseur, origineDe, urlDe, type ReglageWeb } from "../../../src/web/fournisseurs-web";
import { lireReglageSauvegarde, lireServiceSaisi, poserReglageSauvegarde, poserServiceSaisi } from "../web";
import { langue, message, tx } from "../i18n";
import type { EtatCle } from "../../../src/web/cle-anthropic";
import { versionPublique } from "../../../src/forfait/cle";
import { messageService } from "../../../src/i18n/erreurs-service";

export function ReglagesClaudeWeb() {
  const t = tx().claudeWeb;
  const [reglage, setReglage] = useState<ReglageWeb>(() => reglageFournisseur());
  const f = fournisseurDe(reglage.id)!;
  const [cle, setCle] = useState("");
  const [session, setSession] = useState(false);
  const [etat, setEtat] = useState<EtatCle>("aucune");
  const [liste, setListe] = useState<string[]>([]);
  const [test, setTest] = useState<string | null>(null);
  const [avis, setAvis] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);
  const c = coffreDe(reglage.id);
  useEffect(() => { c.etat().then(setEtat); setListe([]); setTest(null); }, [reglage.id]);
  const garder = (r: ReglageWeb) => { poserReglageFournisseur(r); setReglage(reglageFournisseur()); };
  const faire = async (g: () => Promise<string>) => {
    setAvis(null);
    try { setAvis({ ton: "ok", texte: await g() }); } catch (e) { setAvis({ ton: "erreur", texte: message((e as Error).message) }); }
  };
  const charger = async () => { const l = await modelesDuFournisseur(f, reglage, await c.lire(origineDe(f, reglage))); setListe(l); return l.length; };
  const propositions = [...new Set([...liste, ...Object.values(f.modeles)])];
  return (
    <div className="reglages-claude">
      <p>{t.intro}</p>
      <label className="champ etroit"><span className="libelle">{t.fournisseur}</span>
        <select value={reglage.id} onChange={(e) => garder(reglageDuFournisseur(e.target.value))}>
          {fournisseursWeb().map((x) => <option key={x.id} value={x.id}>{x.local ? t.surOrdinateur(x.nom) : x.nom}</option>)}
        </select>
        <span className="aide-champ">{t.fournisseurAide()}</span>
      </label>
      {f.local ? <label className="champ"><span className="libelle">{t.adresseLocale}</span>
        <input type="url" value={reglage.url ?? ""} placeholder={f.urlBase} onChange={(e) => setReglage({ ...reglage, url: e.target.value })} onBlur={() => garder(reglage)} />
        <span className="aide-champ">{t.localAide}</span>
      </label> : <>
        <h3>{t.cleDe(f.nom)}</h3>
        <p className="aide">{t.cleAideFournisseur(f.nom)}</p>
        <p role="status">{etat === "gardee" ? t.garde : etat === "session" ? t.enSession : t.aucune}</p>
        <label className="champ"><span className="libelle">{t.cleChampDe(f.nom)}</span>
          <input type="password" autoComplete="off" spellCheck={false} placeholder={f.id === "anthropic" ? t.clePlaceholder : t.clePlaceholderAutre} value={cle} onChange={(e) => setCle(e.target.value)} />
        </label>
        <label className="interrupteur">
          <input type="checkbox" checked={session} onChange={(e) => setSession(e.target.checked)} />
          <span>{t.session}</span>
        </label>
        <div className="rangee">
          <button type="button" disabled={!cle} onClick={() => faire(async () => { await c.enregistrer(cle, { session, origine: origineDe(f, reglage) }); setCle(""); setEtat(await c.etat()); await charger(); return t.cleEnregistree; })}>{t.enregistrer}</button>
          {etat !== "aucune" ? <button type="button" className="lien" onClick={() => faire(async () => { await c.oublier(); setEtat("aucune"); return t.cleOubliee; })}>{t.oublier}</button> : null}
        </div>
      </>}
      <h3>{t.modeles}</h3>
      <datalist id="modeles-fournisseur">{propositions.map((m) => <option key={m} value={m} />)}</datalist>
      <label className="champ"><span className="libelle">{t.modeleStandard}</span>
        <input list="modeles-fournisseur" value={reglage.standard ?? ""} placeholder={f.modeles.standard ?? t.modeleObligatoire} onChange={(e) => setReglage({ ...reglage, standard: e.target.value })} onBlur={() => garder(reglage)} /></label>
      <label className="champ"><span className="libelle">{t.modeleFort}</span>
        <input list="modeles-fournisseur" value={reglage.fort ?? ""} placeholder={f.modeles.fort ?? t.modeleFacultatif} onChange={(e) => setReglage({ ...reglage, fort: e.target.value })} onBlur={() => garder(reglage)} /></label>
      <p className="aide">{f.modeles.standard ? t.modelesDefaut(f.modeles.standard, f.modeles.fort ?? f.modeles.standard) : t.modelesSansDefaut}</p>
      <div className="rangee">
        <button type="button" onClick={() => faire(async () => { return (await charger()) ? t.listeLue : t.listeVide; })}>{t.chargerListe}</button>
        <button type="button" onClick={() => {
          garder(reglage); setTest(t.testEnCours); setAvis(null);
          testerFournisseur({ id: f.id, url: f.local ? urlDe(f, reglage) : undefined, standard: reglage.standard, fort: reglage.fort }, { cle: () => c.lire(origineDe(f, reglage)), navigateur: true })
            .then((r) => setTest(t.testOk(r.fournisseur, r.modele, r.texte.trim().slice(0, 80), r.connu ? `${r.cout.toFixed(6)} $` : t.coutInconnu)))
            .catch((e) => setTest(t.testEchec(message((e as Error).message))));
        }}>{t.tester}</button>
      </div>
      {test ? <p role="status" className="resultat-test">{test}</p> : null}
      <p className="aide">{t.conseil}</p>
      {versionPublique() ? <p className="aide"><a href={langue() === "en" ? "https://motionstudio.morain.fr/en/privacy/" : "https://motionstudio.morain.fr/confidentialite/"} target="_blank" rel="noopener">{t.confidentialite}</a></p> : null}
      {avis ? <div className={`bandeau ${avis.ton}`} role="status">{avis.texte}</div> : null}
    </div>
  );
}

/** Service facultatif : adresse vide par défaut, même en version publique ; connexion par lien, déconnexion. */
export function ReglagesServiceWeb() {
  const t = tx().claudeWeb;
  const reglage = lireReglageSauvegarde();
  const [service, setService] = useState(reglage?.service ?? lireServiceSaisi());
  const [email, setEmail] = useState("");
  // Le lien du mail ouvre le studio avec ?jeton=… : il est déjà dans le champ, il reste à « Se connecter ».
  const [lien, setLien] = useState(() => new URLSearchParams(location.search).get("jeton")?.match(/^[0-9a-f]{64}$/)?.[0] ?? "");
  const [compte, setCompte] = useState<{ email: string } | null>(null);
  const [avis, setAvis] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);

  const lireCompte = async () => {
    const r = lireReglageSauvegarde();
    if (!r) { setCompte(null); return; }
    const x = await fetch(`${r.service.replace(/\/$/, "")}/v1/compte`, { headers: { authorization: `Bearer ${r.session}` } }).catch(() => null);
    setCompte(x?.ok ? await x.json() : null);
  };
  useEffect(() => { lireCompte(); }, []);
  const faire = async (f: () => Promise<string>) => {
    setAvis(null);
    try { setAvis({ ton: "ok", texte: await f() }); } catch (e) { setAvis({ ton: "erreur", texte: message((e as Error).message) }); }
  };
  const base = () => service.trim().replace(/\/$/, "");
  const poster = async (chemin: string, corps: unknown) => {
    const r = await fetch(`${base()}${chemin}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(messageService(j, r.status, `erreur ${r.status}`));
    return j;
  };

  return (
    <div className="reglages-claude">
      <p>{t.serviceIntro}</p>
      <p role="status">{compte ? t.connecte(compte.email) : t.nonConnecte}</p>
      <label className="champ"><span className="libelle">{t.adresse}</span>
        <input type="url" value={service} placeholder="https://…" onChange={(e) => setService(e.target.value)} />
      </label>
      <div className="rangee">
        <button type="button" onClick={() => faire(async () => { poserServiceSaisi(base()); return base() ? t.adresseEnregistree : t.adresseOubliee; })}>{t.enregistrerAdresse}</button>
      </div>
      {service.trim() ? <>
        <div className="rangee">
          <input type="email" aria-label={t.email} placeholder={t.email} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="button" disabled={!email} onClick={() => faire(async () => { await poster("/v1/connexion", { email, langue: langue() }); return t.lienEnvoye; })}>{t.recevoir}</button>
        </div>
        <div className="rangee">
          <input aria-label={t.lien} placeholder={t.lien} value={lien} onChange={(e) => setLien(e.target.value)} />
          <button type="button" disabled={!lien} onClick={() => faire(async () => {
            const jeton = /[?&#]jeton=([0-9a-f]{64})/.exec(lien)?.[1] ?? (/^[0-9a-f]{64}$/.test(lien.trim()) ? lien.trim() : null);
            if (!jeton) throw new Error(t.lienIllisible);
            const r = await poster("/v1/connexion/verifier", { jeton }) as { session: string; email: string };
            poserReglageSauvegarde({ service: base(), session: r.session });
            setLien("");
            await lireCompte();
            return t.connecte(r.email);
          })}>{t.seConnecter}</button>
          {reglage ? <button type="button" className="lien" onClick={() => { poserReglageSauvegarde(null); setCompte(null); }}>{t.deconnecter}</button> : null}
        </div>
      </> : null}
      {avis ? <div className={`bandeau ${avis.ton}`} role="status">{avis.texte}</div> : null}
    </div>
  );
}
