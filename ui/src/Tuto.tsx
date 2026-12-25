// Tuto de bienvenue (24/12) : quatre écrans dessinés avec les pièces de l'éditeur, pour savoir où l'on va avant de
// commencer. S'ouvre seul une fois, au premier accueil sans film ; « Comment ça marche » et l'accueil le rouvrent. Il ne
// remplace pas le guide du premier film (Visite.tsx), qui accompagne les vrais gestes : son dernier écran le lance.
import { useEffect, useRef, useState } from "react";
import { ta } from "./i18n/aide";
import { estWeb } from "./web";
import { lancerVisite } from "./Visite";

const CLE = "ms-tuto";
let ouvrir: (() => void) | null = null;
/** Ouvre le tuto (accueil, « Comment ça marche »). */
export const lancerTuto = () => ouvrir?.();

/** Premier accueil sans film : une seule fois, et jamais à qui a déjà vu le guide. */
export function proposerTuto() {
  try { if (localStorage.getItem(CLE) === null && localStorage.getItem("ms-visite") === null) lancerTuto(); } catch { /* stockage refusé : pas de tuto imposé à chaque visite */ }
}

export function Tuto() {
  const [ouvert, setOuvert] = useState(false);
  const [n, setN] = useState(0);
  const boite = useRef<HTMLDialogElement>(null);
  const suite = useRef<HTMLButtonElement>(null);
  useEffect(() => { ouvrir = () => { setN(0); setOuvert(true); }; return () => { ouvrir = null; }; }, []);
  useEffect(() => { if (ouvert && !boite.current?.open) { boite.current?.showModal(); suite.current?.focus(); } }, [ouvert]);
  // Un changement de page (retour du navigateur, lien ouvert) le ferme : il ne doit jamais bloquer une autre page.
  useEffect(() => {
    if (!ouvert) return;
    const f = () => boite.current?.close();
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, [ouvert]);
  if (!ouvert) return null;

  const t = ta().tuto;
  const etapes = estWeb() ? t.etapesWeb : t.etapes;
  const derniere = n === etapes.length - 1;
  const fini = () => { try { localStorage.setItem(CLE, "1"); } catch { /* pour cette page */ } setOuvert(false); };
  const aller = (i: number) => setN(Math.max(0, Math.min(etapes.length - 1, i)));
  return (
    <dialog ref={boite} className="tuto" aria-labelledby="tuto-titre" onClose={fini}
      onKeyDown={(e) => { if (e.key === "ArrowRight") aller(n + 1); if (e.key === "ArrowLeft") aller(n - 1); }}>
      <div className="tuto-dessin" key={n} aria-hidden="true">{n === 0 ? <Depart web={estWeb()} /> : n === 1 ? <Scenes /> : n === 2 ? <Retouche /> : <Formats />}</div>
      <div className="tuto-texte" aria-live="polite">
        <p className="visite-compte">{t.compte(n + 1, etapes.length)}</p>
        <h2 id="tuto-titre">{etapes[n].titre}</h2>
        <p>{etapes[n].texte}</p>
      </div>
      <div className="tuto-actions">
        <button type="button" className="lien" onClick={() => boite.current?.close()}>{derniere ? t.fermer : t.passer}</button>
        <span className="rangee">
          {n > 0 ? <button type="button" onClick={() => aller(n - 1)}>{t.precedent}</button> : null}
          <button type="button" ref={suite} className="principal" onClick={() => { if (!derniere) return aller(n + 1); boite.current?.close(); lancerVisite(); }}>{derniere ? t.commencer : t.suivant}</button>
        </span>
      </div>
    </dialog>
  );
}

const Depart = ({ web }: { web: boolean }) => (
  <div className="td-depart">
    <span className="td-champ">{web ? ta().tuto.dessin.brief : "https://exemple.fr"}<i /></span>
    <span className="td-releve"><b style={{ background: "#17171a" }} /><b style={{ background: "#ff5b2e" }} /><b style={{ background: "#e9e9e6" }} /><em>Aa</em><em>16:9</em></span>
  </div>
);
const Scenes = () => (
  <div className="td-scenes">{ta().tuto.dessin.scenes.map((s, i) => <span key={s} style={{ flexGrow: [3, 4, 5, 2][i] }} className={i === 1 ? "active" : ""}>{s}</span>)}</div>
);
const Retouche = () => {
  const d = ta().tuto.dessin;
  return <div className="td-retouche"><s>{d.avant}</s><span className="td-champ">{d.demande}<i /></span><strong>{d.apres}</strong></div>;
};
const Formats = () => (
  <div className="td-formats">{[["16:9", 112, 63], ["4:5", 70, 88], ["1:1", 76, 76], ["9:16", 54, 96]].map(([f, l, h]) => <span key={f} style={{ width: l, height: h }}>{f}</span>)}</div>
);
