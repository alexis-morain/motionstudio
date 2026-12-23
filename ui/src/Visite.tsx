// Guide du premier film (prise en main, 23/12) : une bulle non modale posée à côté de l'élément réel (data-visite),
// qui avance seule quand l'utilisateur fait l'action. Logique dans visite.ts. Hors de son écran, le guide se réduit en
// une pastille « Reprendre ». Échap ou « Fermer » le termine ; la page « Comment ça marche » le relance.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ta } from "./i18n/aide";
import "./prise-en-main.css";
import {
  ETAPES, avancerSelonContexte, demarrer, etapeDe, etapePrecedente, etapeSuivante, fermer, indexEtape, lireEtat, routeDeReprise, surSonEcran,
  type ContexteVisite, type EtatVisite,
} from "./visite-etapes";

const CLE = "ms-visite";
type Film = NonNullable<ContexteVisite["film"]>;

// État partagé : guide (gardé dans le navigateur) et éditeur ouvert (signalé par Studio).
let etat: EtatVisite | null = (() => { try { return lireEtat(localStorage.getItem(CLE)); } catch { return null; } })();
// Premier lancement (décision d'Alexis, 23/12) : « ms-visite » jamais posé et l'accueil vu sans film. Le guide démarre
// alors seul au premier pas vers Nouveau film ; l'accueil et son film d'exemple passent d'abord.
const jamaisPose = (() => { try { return localStorage.getItem(CLE) === null; } catch { return false; } })();
let premierLancement = false;
let editeur: Film | null = null;
let focusVoulu = false;
const ecouteurs = new Set<() => void>();
const prevenir = () => { for (const f of ecouteurs) f(); };
const abonner = (f: () => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; };

function poser(e: EtatVisite | null, focus = false) {
  etat = e;
  focusVoulu = focus;
  try { if (e) localStorage.setItem(CLE, JSON.stringify(e)); else localStorage.removeItem(CLE); } catch { /* stockage refusé : pour cette page */ }
  prevenir();
}

/** Lance le guide depuis le début et ouvre Nouveau film (accueil, page d'aide). */
export function lancerVisite(route = "#/nouveau") {
  poser(demarrer(), true);
  location.hash = route;
}

/** Accueil sans film : le guide démarrera seul en arrivant sur Nouveau film, s'il n'a jamais été lancé ni fermé. */
export function noterPremierLancement() {
  if (jamaisPose && etat === null) premierLancement = true;
}

/** Studio : l'éditeur ouvert et son état (null en le quittant). */
export function signalerEditeur(f: Film | null) {
  if (JSON.stringify(f) === JSON.stringify(editeur)) return;
  editeur = f;
  prevenir();
}

const reduit = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Visite({ page }: { page: string }) {
  const [, setVersion] = useState(0);
  useEffect(() => abonner(() => setVersion((v) => v + 1)), []);
  const ctx: ContexteVisite = { page, ...(editeur && editeur.nom === page ? { film: editeur } : {}) };

  // Démarrage seul : sans voler le focus (le guide reste non modal ; Échap ou « Fermer le guide » le ferment).
  useEffect(() => {
    if (premierLancement && page === "nouveau" && etat === null) { premierLancement = false; poser(demarrer()); }
  }, [page]);

  // Avance selon l'écran (projet créé, storyboard prêt, onglet Export, film rendu).
  useEffect(() => {
    if (!etat || etat.fini) return;
    const suivant = avancerSelonContexte(etat, ctx);
    if (JSON.stringify(suivant) !== JSON.stringify(etat)) poser(suivant);
  });

  if (!etat || etat.fini) return null;
  if (!surSonEcran(etat, ctx)) return <Pastille e={etat} />;
  return <Bulle e={etat} film={ctx.film} />;
}

function Pastille({ e }: { e: EtatVisite }) {
  const t = ta().visite;
  return (
    <div className="visite-pastille">
      <button type="button" onClick={() => { focusVoulu = true; location.hash = routeDeReprise(e); }}>{t.reprendre(indexEtape(e) + 1, ETAPES.length)}</button>
      <button type="button" className="icone" aria-label={t.fermer} title={t.fermer} onClick={() => poser(fermer(e))}>×</button>
    </div>
  );
}

// `docke` : bulle collée en bas de l'écran (petit écran, ou pas de place près de la cible), en haut si la cible est dessous.
type Place = { haut: number; gauche: number; docke: false | "bas" | "haut" } | null;

function Bulle({ e, film }: { e: EtatVisite; film?: Film }) {
  const t = ta().visite;
  const etape = etapeDe(e);
  const brief = etape.id === "preparation" && film?.sansSite && !film.travail;
  const textes = t.etapes[brief ? "preparationBrief" : etape.id];
  const ancre = brief ? "ecrire-storyboard" : etape.ancre;
  const n = indexEtape(e) + 1;
  const derniere = n === ETAPES.length;
  const boite = useRef<HTMLDivElement>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const [place, setPlace] = useState<Place>(null);

  // Cible : contour accent, ramenée à l'écran à chaque nouvelle étape.
  useEffect(() => {
    let cible: Element | null = null;
    let vue = false;
    const suivre = () => {
      const el = document.querySelector(`[data-visite="${ancre}"]`);
      if (el !== cible) { cible?.classList.remove("visite-cible"); cible = el; cible?.classList.add("visite-cible"); vue = false; }
      const p = placer(el, boite.current);
      // Bulle en bas d'écran : la page garde de quoi faire défiler la cible au-dessus d'elle.
      document.documentElement.style.setProperty("--visite-reserve", p?.docke ? `${(boite.current?.offsetHeight ?? 180) + 24}px` : "0px");
      if (el && !vue) { vue = true; el.scrollIntoView?.({ block: p?.docke ? "center" : "nearest", behavior: reduit() ? "auto" : "smooth" }); }
      setPlace(p);
    };
    suivre();
    const minuterie = setInterval(suivre, 250);
    addEventListener("resize", suivre);
    addEventListener("scroll", suivre, true);
    return () => { clearInterval(minuterie); removeEventListener("resize", suivre); removeEventListener("scroll", suivre, true); cible?.classList.remove("visite-cible"); document.documentElement.style.removeProperty("--visite-reserve"); };
  }, [ancre]);

  // Le téléchargement termine le guide.
  useEffect(() => {
    if (etape.id !== "telecharger") return;
    const f = (ev: Event) => { if ((ev.target as Element | null)?.closest?.('[data-visite="telecharger"]')) poser(fermer(e)); };
    document.addEventListener("click", f, true);
    return () => document.removeEventListener("click", f, true);
  }, [etape.id]);

  // Focus sur la bulle quand l'utilisateur a choisi l'étape (début, Suivant, Précédent, Reprendre) ; jamais volé sinon.
  // (Après la première mesure : une bulle encore masquée ne prend pas le focus.)
  const placee = place !== null;
  useLayoutEffect(() => { if (focusVoulu && placee) { focusVoulu = false; titre.current?.focus({ preventScroll: true }); } }, [e.etape, placee]);

  // Échap : depuis la bulle, ou quand rien d'autre n'a le focus.
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented) return;
      const a = document.activeElement;
      if (a && a !== document.body && !boite.current?.contains(a)) return;
      poser(fermer(e));
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [e]);

  const style = place ? (place.docke ? undefined : { top: place.haut, left: place.gauche }) : { visibility: "hidden" as const };
  return (
    <div ref={boite} className={`visite-bulle${place?.docke ? ` docke ${place.docke}` : ""}`} style={style} role="dialog" aria-modal="false"
      aria-labelledby="visite-titre" aria-describedby="visite-texte">
      <p className="visite-compte">{t.etape(n, ETAPES.length)}</p>
      <h2 id="visite-titre" ref={titre} tabIndex={-1} aria-live="polite">{textes.titre}</h2>
      <p id="visite-texte">{textes.texte}</p>
      <div className="visite-actions">
        {n > 1 && etapeDe(etapePrecedente(e)).ecran === etape.ecran ? (
          <button type="button" className="lien" onClick={() => poser(etapePrecedente(e), true)}>{t.precedent}</button>
        ) : <span />}
        <span className="rangee">
          <button type="button" className="lien" onClick={() => poser(fermer(e))} title={t.fermerAide}>{t.fermer}</button>
          {etape.action ? null : <button type="button" className="principal" onClick={() => poser(etapeSuivante(e), true)}>{derniere ? t.terminer : t.suivant}</button>}
        </span>
      </div>
    </div>
  );
}

const LARGEUR = 320;
const MARGE = 12;

/** Place de la bulle près de la cible ; sur petit écran ou sans cible, en bas de l'écran. */
function placer(cible: Element | null, bulle: HTMLElement | null): Place {
  const l = innerWidth, h = innerHeight;
  const hb = bulle?.offsetHeight ?? 180;
  const r = cible?.getBoundingClientRect();
  const docke = (): Place => ({ haut: 0, gauche: 0, docke: r && r.bottom > h - hb - 2 * MARGE && r.top > hb + 2 * MARGE ? "haut" : "bas" });
  if (!cible || !r || l < 720) return docke();
  const borne = (v: number, max: number) => Math.max(MARGE, Math.min(v, max - MARGE));
  // À droite, à gauche (l'inspecteur est à droite : la bulle passe sur l'aperçu), dessous, dessus.
  if (r.right + MARGE + LARGEUR < l - MARGE) return { haut: borne(r.top, h - hb), gauche: r.right + MARGE, docke: false };
  if (r.left - MARGE - LARGEUR > MARGE) return { haut: borne(r.top, h - hb), gauche: r.left - MARGE - LARGEUR, docke: false };
  if (r.bottom + MARGE + hb < h - MARGE) return { haut: r.bottom + MARGE, gauche: borne(r.left, l - LARGEUR), docke: false };
  if (r.top - MARGE - hb > MARGE) return { haut: r.top - MARGE - hb, gauche: borne(r.left, l - LARGEUR), docke: false };
  return docke();
}

// Pour l'accueil : savoir si le guide a déjà été fait ou fermé (on ne le repropose pas en premier).
export function useVisiteFaite(): boolean {
  return useSyncExternalStore(abonner, () => !!etat?.fini);
}
