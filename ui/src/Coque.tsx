// Coque du studio (lot 5.8) : barre latérale claire et repliable, une entrée par page. L'éditeur d'un film garde
// tout l'écran ; il a son propre retour vers les projets.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { tx } from "./i18n";
import { IconeCoeur, IconeEtiquette, IconeExemples, IconeFilm, IconeImage, IconeLivres, IconeMaison, IconeReglages } from "./icones";
import { IconeAide } from "./AideBulle";
import { ta } from "./i18n/aide";

const ENTREES: [string, () => ReactNode][] = [["", IconeMaison], ["exemples", IconeExemples], ["films", IconeFilm], ["bibliotheque", IconeLivres],
  ["marques", IconeEtiquette], ["medias", IconeImage], ["reglages", IconeReglages]];

export function Coque({ route, children }: { route: string; children: ReactNode }) {
  const [replie, setReplie] = useState(() => localStorage.getItem("ms-barre-repliee") === "1");
  const basculer = () => { localStorage.setItem("ms-barre-repliee", replie ? "0" : "1"); setReplie(!replie); };
  const page = route.split("/")[0];
  const t = tx();
  // Petit écran : la navigation tient sur une ligne qui défile ; la page ouverte y reste visible.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const n = nav.current, a = n?.querySelector<HTMLElement>('[aria-current="page"]');
    if (n && a && n.scrollWidth > n.clientWidth) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2;
  }, [page]);
  return (
    <div className={`coque ${replie ? "repliee" : ""}`}>
      <nav ref={nav} className="barre-laterale" aria-label={t.coque.navigation}>
        <div className="marque-app"><span className="pastille-app" aria-hidden="true" />{replie ? null : <strong>{t.app.nom}</strong>}</div>
        <ul>
          {ENTREES.map(([r, Icone]) => { const l = t.coque.entrees[r]; return (
            <li key={r}>
              <a href={`#/${r}`} aria-current={page === r || (r === "" && page === "nouveau") ? "page" : undefined} title={replie ? l : undefined}>
                <span className="initiale" aria-hidden="true"><Icone /></span>{replie ? <span className="visuellement-cache">{l}</span> : <span>{l}</span>}
              </a>
            </li>
          ); })}
        </ul>
        {/* En bas, au-dessus de Replier : « Comment ça marche », puis les crédits et le don. */}
        <div className="liens-bas">
          {([["aide", ta().page.lien, IconeAide], ["credits", ta().credits.lien, IconeCoeur]] as const).map(([r, l, Icone]) => (
            <a key={r} href={`#/${r}`} aria-current={page === r ? "page" : undefined} title={replie ? l : undefined}>
              <span className="initiale" aria-hidden="true"><Icone /></span><span className={replie ? "visuellement-cache" : undefined}>{l}</span>
            </a>
          ))}
        </div>
        <button type="button" className="lien replier" onClick={basculer} aria-expanded={!replie}>{replie ? "»" : t.coque.replier}</button>
      </nav>
      <main className="contenu-coque">{children}</main>
    </div>
  );
}
