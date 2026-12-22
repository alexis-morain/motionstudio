// Réglages du studio web : Claude (clé API Anthropic gardée dans ce navigateur, protégée contre la copie du profil, plan
// 11.5) et, à part, un service facultatif (celui qu'on héberge soi-même : sauvegarde, partage, étude en ligne, médias
// générés). La clé ne s'affiche jamais une fois enregistrée, et ne part qu'à Anthropic. Aucun compte n'est nécessaire.
import { useEffect, useState } from "react";
import { coffre } from "../claude-web";
import { lireReglageSauvegarde, lireServiceSaisi, poserReglageSauvegarde, poserServiceSaisi } from "../web";
import { langue, message, tx } from "../i18n";
import type { EtatCle } from "../../../src/web/cle-anthropic";
import { versionPublique } from "../../../src/forfait/cle";
import { messageService } from "../../../src/i18n/erreurs-service";

export function ReglagesClaudeWeb() {
  const t = tx().claudeWeb;
  const [cle, setCle] = useState("");
  const [session, setSession] = useState(false);
  const [etat, setEtat] = useState<EtatCle>("aucune");
  const [avis, setAvis] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);
  useEffect(() => { coffre.etat().then(setEtat); }, []);
  const faire = async (f: () => Promise<string>) => {
    setAvis(null);
    try { setAvis({ ton: "ok", texte: await f() }); } catch (e) { setAvis({ ton: "erreur", texte: message((e as Error).message) }); }
  };
  return (
    <div className="reglages-claude">
      <p>{t.intro}</p>
      <h3>{t.cle}</h3>
      <p className="aide">{t.cleAide}</p>
      <p role="status">{etat === "gardee" ? t.garde : etat === "session" ? t.enSession : t.aucune}</p>
      <label className="champ"><span className="libelle">{t.cleChamp}</span>
        <input type="password" autoComplete="off" spellCheck={false} placeholder={t.clePlaceholder} value={cle} onChange={(e) => setCle(e.target.value)} />
      </label>
      <label className="interrupteur">
        <input type="checkbox" checked={session} onChange={(e) => setSession(e.target.checked)} />
        <span>{t.session}</span>
      </label>
      <div className="rangee">
        <button type="button" disabled={!cle} onClick={() => faire(async () => { await coffre.enregistrer(cle, { session }); setCle(""); setEtat(await coffre.etat()); return t.cleEnregistree; })}>{t.enregistrer}</button>
        {etat !== "aucune" ? <button type="button" className="lien" onClick={() => faire(async () => { await coffre.oublier(); setEtat("aucune"); return t.cleOubliee; })}>{t.oublier}</button> : null}
      </div>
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
