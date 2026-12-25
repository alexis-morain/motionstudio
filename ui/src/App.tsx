import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Coque } from "./Coque";
import { Films } from "./pages/Films";
import { Bibliotheque } from "./pages/Bibliotheque";
import { Marques } from "./pages/Marques";
import { Medias } from "./pages/Medias";
import { Reglages } from "./pages/Reglages";
import { Exemples } from "./pages/Exemples";
import { Accueil } from "./Accueil";
import { api, type Musique, type Resume } from "./api";
import { Nouveau } from "./Nouveau";
import { Studio } from "./Studio";
import { useLangue } from "./i18n";
import { Aide } from "./pages/Aide";
import { Visite } from "./Visite";
import { Tuto } from "./Tuto";
import { Credits } from "./pages/Credits";

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const f = () => setHash(location.hash);
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return decodeURIComponent(hash.replace(/^#\/?/, ""));
}

// Changer de langue (Réglages) remonte tout le studio dans la nouvelle langue.
export function App() {
  const langue = useLangue();
  return <Routes key={langue} />;
}

function Routes() {
  const route = useHash();
  const [films, setFilms] = useState<Resume[]>([]);
  const [musiques, setMusiques] = useState<Record<string, Musique>>({});
  const [charge, setCharge] = useState(false);
  const rafraichir = useCallback(() => { api.films().then((f) => { setFilms(f); setCharge(true); }).catch(() => {}); }, []);
  useEffect(() => {
    rafraichir();
    api.musiques().then(setMusiques).catch(() => {});
    const t = setInterval(rafraichir, 5000);
    return () => clearInterval(t);
  }, [rafraichir]);

  // Routes (lot 5.8) : les pages de la coque, sinon un nom de film ouvre son éditeur (plein écran).
  const [chemin, requete = ""] = route.split("?");
  const [page, sous] = chemin.split("/");
  const params = new URLSearchParams(requete);
  // Guide du premier film (prise en main) : monté sur toutes les pages, il se montre là où son étape se joue.
  const dans = (x: ReactNode) => <><Coque route={chemin}><Tuto />{x}</Coque><Visite page={page} /></>;
  if (page === "exemples") return dans(<Exemples />);
  if (page === "nouveau") return dans(<Nouveau cree={(n) => { rafraichir(); location.hash = `#/${n}`; }} depart={params} />);
  if (page === "films") return dans(<Films films={films} rafraichir={rafraichir} />);
  if (page === "bibliotheque") return dans(<Bibliotheque />);
  if (page === "marques") return dans(<Marques slug={sous} />);
  if (page === "medias") return dans(<Medias />);
  if (page === "reglages") return dans(<Reglages section={sous} />);
  if (page === "aide") return dans(<Aide />);
  if (page === "credits") return dans(<Credits />);
  if (page) return <><Studio key={page} nom={page} musiques={musiques} rafraichirListe={rafraichir} /><Visite page={page} /></>;
  return dans(<Accueil films={films} rafraichir={rafraichir} lanceur charge={charge} />);
}
