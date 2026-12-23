// Dépenses du modèle d'IA payé à l'appel et plafond du film, dans l'en-tête du studio (local et web) : un bouton qui montre
// dépensé et plafond, un panneau pour régler le plafond. Absent quand rien n'est payé à l'appel : abonnement, modèle local.
import { useEffect, useId, useRef, useState } from "react";
import { api, type Detail } from "./api";
import { useCapacites } from "./capacites";
import { message as traduire, montant, tx } from "./i18n";

export function DepensesFilm({ d, recharger }: { d: Detail; recharger: () => Promise<void> }) {
  const t = tx().depenses;
  const { depense, inconnus, plafond, defaut, propre, erreur } = d.plafondModele;
  const capacites = useCapacites();
  const [ouvert, setOuvert] = useState(false);
  const [valeur, setValeur] = useState("");
  const [echec, setEchec] = useState<string | null>(null);
  const racine = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!ouvert) return;
    const clic = (e: MouseEvent) => { if (!racine.current?.contains(e.target as Node)) setOuvert(false); };
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOuvert(false); bouton.current?.focus(); } };
    document.addEventListener("mousedown", clic);
    document.addEventListener("keydown", touche);
    return () => { document.removeEventListener("mousedown", clic); document.removeEventListener("keydown", touche); };
  }, [ouvert]);
  if (!capacites?.payeALAppel && !depense && !inconnus && !propre) return null;

  const usd = (v: number) => montant(v, "USD");
  const depenseTexte = inconnus ? t.auMoins(usd(depense)) : usd(depense);
  const plafondTexte = plafond ? usd(plafond) : null;
  const basculer = () => { setValeur(plafond === null ? "" : String(plafond)); setEchec(null); setOuvert(!ouvert); };
  const regler = async (v: number | null) => {
    try { await api.reglerPlafond(d.nom, v); await recharger(); setOuvert(false); bouton.current?.focus(); } catch (e) { setEchec(traduire((e as Error).message)); }
  };
  return (
    <div className="depenses" ref={racine}>
      <button type="button" ref={bouton} className="depenses-bouton" aria-expanded={ouvert} aria-controls={id} aria-label={t.aria(depenseTexte, plafondTexte)} onClick={basculer}>
        {t.bouton(usd(depense), plafondTexte)}
      </button>
      {ouvert ? (
        <form id={id} className="depenses-panneau" aria-label={t.titre} onSubmit={(e) => { e.preventDefault(); regler(Number(valeur)); }}>
          <h3>{t.titre}</h3>
          <dl><dt>{t.depense}</dt><dd>{depenseTexte}</dd><dt>{t.plafond}</dt><dd>{plafondTexte ?? (erreur ? "?" : t.sansPlafond)}</dd></dl>
          <p className="aide">{t.texte}</p>
          {inconnus ? <p className="aide">{t.inconnus(inconnus)}</p> : null}
          <label className="champ">
            <span className="libelle">{t.champ}</span>
            <input type="number" min={0} step="any" required value={valeur} onChange={(e) => setValeur(e.target.value)} />
            <span className="aide-champ">{t.aide}</span>
          </label>
          {echec ?? erreur ? <p className="depenses-erreur" role="alert">{echec ?? traduire(erreur!)}</p> : null}
          <button type="submit">{t.regler}</button>
          {propre && defaut ? <button type="button" className="lien" onClick={() => regler(null)}>{t.parDefaut(usd(defaut))}</button> : null}
        </form>
      ) : null}
    </div>
  );
}
