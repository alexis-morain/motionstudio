// Enregistrement d'écran du studio web (lot W6) : une page d'un autre site montrée dans le studio (iframe sandbox ;
// clics notés quand la page les envoie par SCRIPT_CLICS, zoom au rendu), ou un autre onglet, une fenêtre, l'écran (sans
// clic). La vidéo est convertie dans la page (Mediabunny : MP4, images clés toutes les 0,5 s) puis rangée dans videos/
// avec son journal de clics.
import { useRef, useState } from "react";
import { journalClicsPage } from "../../src/zoom/clics-page";
import { adresseFilmable } from "../../src/zoom/page-filmee";
import { decoupagePossible, type Enregistrement, type EnCours } from "../../src/web/enregistreur";
import { api } from "./api";
import { tx } from "./i18n";

type Etat = { etape: "repos" } | { etape: "page"; adresse: string } | { etape: "enregistrement"; mode: "page" | "libre"; adresse?: string; debut: number } | { etape: "conversion"; progression: number };

export async function enregistrerVideoConvertie(nom: string, r: Enregistrement, progres?: (p: number) => void) {
  const { convertirPourScene } = await import("../../src/web/convertir-video");
  const v = await convertirPourScene(r.video, { progres });
  const journal = r.clicsPossibles ? journalClicsPage(r.clics, { debut: r.debut, video: { largeur: v.largeur, hauteur: v.hauteur }, zone: r.zone, duree: v.duree }) : null;
  return api.envoyerVideo(nom, v.mp4, "enregistrement.mp4", journal?.clics.length ? journal : null);
}

export function EnregistrerWeb({ nom, duree, desactive, fini }: { nom: string; duree: number; desactive: boolean; fini: (message: string, erreur?: boolean) => void }) {
  const t = tx().enregistrement;
  const [etat, setEtat] = useState<Etat>({ etape: "repos" });
  const [adresse, setAdresse] = useState("");
  const zone = useRef<HTMLDivElement>(null);
  const enCours = useRef<EnCours | null>(null);

  const terminer = async (e: Promise<Enregistrement>) => {
    try {
      const r = await e;
      setEtat({ etape: "conversion", progression: 0 });
      const { clics } = await enregistrerVideoConvertie(nom, r, (p) => setEtat({ etape: "conversion", progression: p }));
      const code = r.raison ?? (r.clicsPossibles ? "page-muette" : null);
      fini((clics ? t.avecClics(clics) : t.sansZoom(code ? t.sansClics[code] : null)) + (r.fenetreEntiere ? t.fenetreEntiere : ""));
    } catch (x) {
      fini(t.impossible((x as Error).message), true);
    } finally {
      enCours.current = null;
      setEtat({ etape: "repos" });
    }
  };

  const demarrer = async (mode: "page" | "libre") => {
    try {
      const { demarrerEnregistrement } = await import("../../src/web/enregistreur");
      const c = await demarrerEnregistrement({ mode, element: mode === "page" ? zone.current ?? undefined : undefined, dureeMax: duree });
      enCours.current = c;
      setEtat({ etape: "enregistrement", mode, adresse: etat.etape === "page" ? etat.adresse : undefined, debut: Date.now() });
      void terminer(c.fini);
    } catch (x) {
      fini(t.refuse((x as Error).message), true);
      if (mode === "libre") setEtat({ etape: "repos" });
    }
  };

  const verifiee = adresseFilmable(adresse, location.origin);
  const montree = etat.etape === "page" ? etat.adresse : etat.etape === "enregistrement" && etat.mode === "page" ? etat.adresse : undefined;
  return (
    <>
      <div className="actions-medias">
        <input className="champ-adresse" type="url" placeholder={t.placeholder} value={adresse} onChange={(e) => setAdresse(e.target.value)} aria-label={t.aria} />
        {adresse.trim() && !verifiee.ok ? <p className="aide erreur-champ">{t.refus[verifiee.code]}</p> : null}
        <button type="button" disabled={desactive || etat.etape !== "repos" || !verifiee.ok} onClick={() => verifiee.ok && setEtat({ etape: "page", adresse: verifiee.url })}>{t.montrer}</button>
        <button type="button" disabled={desactive || etat.etape !== "repos"} onClick={() => demarrer("libre")} title={t.autreTitre}>{t.autre}</button>
      </div>
      <p className="aide">{t.aide}</p>
      {etat.etape === "conversion" ? <p className="aide" role="status">{t.conversion(Math.round(etat.progression * 100))}</p> : null}
      {etat.etape === "enregistrement" && etat.mode === "libre" ? (
        <div className="barre-enregistrement flottante" role="status">
          <span className="point-rouge" aria-hidden="true" /> {t.enCours(duree)}
          <button type="button" onClick={() => enCours.current?.arreter()}>{t.arreter}</button>
        </div>
      ) : null}
      {montree !== undefined ? (
        <div className="voile-enregistrement">
          <div className="barre-enregistrement" role="status">
            {etat.etape === "enregistrement" ? <><span className="point-rouge" aria-hidden="true" /> {t.enCours(duree)}
              <button type="button" onClick={() => enCours.current?.arreter()}>{t.arreter}</button></>
              : <><span>{montree}{decoupagePossible() ? "" : t.fenetreEntiereAvant}</span>
                <button type="button" className="principal" onClick={() => demarrer("page")}>{t.demarrer}</button>
                <button type="button" onClick={() => setEtat({ etape: "repos" })}>{tx().commun.fermer}</button></>}
          </div>
          <div className="zone-demo" ref={zone}>
            <iframe src={montree} title={t.cadre} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />
          </div>
        </div>
      ) : null}
    </>
  );
}
