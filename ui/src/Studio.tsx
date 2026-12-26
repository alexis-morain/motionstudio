import type { PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { dureeFilmImages, film as schemaFilm, FPS, TRANSITIONS, type Film, type Scene, type Transition } from "../../src/film/schema";
import { regleParPaire } from "../../src/film/raccord";
import { peutPrendreUnFondFort, scenesFortes } from "../../src/film/temps-fort";

import { api, type Detail, type Musique, type Voix } from "./api";
import { Apercu } from "./Apercu";
import { RESEAUX, type Reseau } from "../../src/film/zones-reseaux";
import { Planche } from "./Planche";
import { departScene, filmDesVignettes, ouvreLaPlanche } from "./storyboard-images";
import { useFilmDesVignettes, Vignette } from "./Vignette";
import { appliquerStyle, memeStyle, scenesTemoins } from "../../src/storyboard/directions-pur";
import { appliquerVariante, memesTextes, peutVarier, variantesUtiles } from "../../src/storyboard/variantes-pur";
import { amorce, type ChampVise } from "./clic-apercu";
import type { Vise } from "./viser";
import type { DemandePassee } from "../../src/storyboard/fil-demandes";
import { estWeb } from "./web";
import { etatQualiteMaximaleIci } from "../../src/web/html-in-canvas";
import { Timeline } from "./Timeline";
import { EnregistrerWeb } from "./EnregistrerWeb";
import { useImageLecteur } from "./lecteur";
import { Champ, ChampsScene, nomsScenes, resumeScene, sceneParDefaut, typesDisponibles } from "./Editeur";
import { credit, dateCourte, langue, ligneJournal, message as traduire, montant, secondes, travail, tx } from "./i18n";
import { IconeAnnuler, IconeBas, IconeCamera, IconeCopie, IconeCorbeille, IconeEcran, IconeEnvoi, IconeExport, IconeGlobe, IconeHaut, IconePlume, IconePlus, IconeRetablir, IconeRetour } from "./icones";
import { Segmente } from "./Nouveau";
import { useCapacites } from "./capacites";
import { creditsGeneration, creditsMusique } from "../../src/fournisseurs/medias-commun";
import { AideBulle } from "./AideBulle";
import { DepensesFilm } from "./DepensesFilm";
import { ta } from "./i18n/aide";
import { ecartDuree } from "./visite-etapes";
import { signalerEditeur } from "./Visite";
import { annonceFin, reecritLeFilm } from "./fin-travail";
import { creerSauvegarde, type EtatSauvegarde } from "./sauvegarde";
import { annuler, historiqueVide, noter, raccourci, retablir, type Historique } from "./historique";

type Onglet = "scene" | "style" | "audio" | "medias" | "export";
const ONGLETS: Onglet[] = ["scene", "style", "audio", "medias", "export"];
const sec = secondes;
// Dernière ligne du journal d'un travail, traduite quand elle est connue (le journal reste en français).
// Une ligne restée en français est marquée comme telle (lang="fr").
function Ligne({ texte }: { texte: string }) {
  const l = ligneJournal(texte);
  return l === texte && langue() !== "fr" ? <span lang="fr">{texte}</span> : <>{l}</>;
}
const derniere = (d: Detail) => <Ligne texte={d.journal.at(-1) ?? ""} />;

// Le total du film n'est pas répété à côté du bouton des dépenses quand il n'y a que celles du modèle.
const totalDejaDit = (d: Detail) => d.plafondModele.depense > 0 && Object.keys(d.coutTotal).length === 1 && Math.abs((d.coutTotal.USD ?? 0) - d.plafondModele.depense) < 0.001;

export function Studio({ nom, musiques, rafraichirListe }: { nom: string; musiques: Record<string, Musique>; rafraichirListe: () => void }) {
  const t = tx();
  const [d, setD] = useState<Detail | null>(null);
  const [brouillon, setBrouillon] = useState<Film | null>(null);
  const [modifie, setModifie] = useState(false);
  const [selection, setSelection] = useState(0);
  const [onglet, setOnglet] = useState<Onglet>("scene");
  const [vue, setVue] = useState<"apercu" | "planche">("apercu");
  const [reseau, setReseau] = useState<"aucun" | Reseau>("aucun");
  const [voirReference, setVoirReference] = useState(false);
  const [message, setMessage] = useState<{ ton: "ok" | "erreur"; texte: string; voirFilm?: boolean } | null>(null);
  const lecteur = useRef<PlayerRef>(null);

  // Date du storyboard lu sur le disque, envoyée à chaque enregistrement (écriture concurrente).
  const dateLue = useRef<number | undefined>(undefined);
  // `garder` : après notre propre enregistrement, le brouillon reste tel qu'il est à l'écran (le serveur retire les
  // espaces de fin, ce qui mangerait l'espace qu'on vient de taper).
  const lire = useCallback(async (garder: boolean) => {
    try {
      const x = await api.film(nom);
      dateLue.current = x.dateStoryboard;
      setD(x);
      if (!garder) setModifie((m) => { if (!m && x.storyboard) setBrouillon(x.storyboard); return m; });
    } catch (e) { setMessage({ ton: "erreur", texte: traduire((e as Error).message) }); }
  }, [nom]);
  const charger = useCallback(() => lire(false), [lire]);

  useEffect(() => { charger(); }, [charger]);
  // Guide du premier film : l'éditeur dit où il en est (storyboard, travail, onglet, film rendu).
  useEffect(() => {
    signalerEditeur(d ? { nom, storyboard: !!brouillon, travail: d.travail?.type ?? null, etat: d.etat, onglet, sansSite: !!d.projet.sansSite } : null);
  }, [d, nom, !!brouillon, onglet]);
  useEffect(() => () => signalerEditeur(null), []);
  useEffect(() => {
    if (!d?.travail) return;
    const t = setInterval(() => { charger(); rafraichirListe(); }, 1500);
    return () => clearInterval(t);
  }, [d?.travail, charger, rafraichirListe]);

  // Fin d'un travail du moteur (audit du 25/12) : le bandeau « lancé » laisse la place à l'issue, film prêt ou échec
  // avec sa raison. Le studio web annonce ses fins lui-même (ci-dessous).
  const suivi = useRef<string | null>(null);
  useEffect(() => {
    if (!d || estWeb()) return;
    const a = annonceFin(suivi.current, d);
    suivi.current = d.travail?.type ?? null;
    if (!a) return;
    if (a.ton === "ok" && ouvreLaPlanche(a.type)) setVue("planche"); // un storyboard neuf se relit d'abord en images
    if (a.ton === "erreur") setMessage({ ton: "erreur", texte: t.studio.echecTravail(travail(a.type), ligneJournal(a.raison)) });
    else if (a.film) setMessage({ ton: "ok", texte: t.studio.filmPret, voirFilm: true });
    else setMessage({ ton: "ok", texte: t.claudeWeb.fini(travail(a.type)) });
  }, [d]);

  // Studio web (lot W7) : fin d'un travail Claude mené dans la page, annoncée en bandeau.
  useEffect(() => {
    if (!estWeb()) return;
    const f = (e: Event) => {
      const x = (e as CustomEvent<{ nom: string; type: string; ok: boolean; texte: string }>).detail;
      if (x.nom !== nom) return;
      setMessage(x.ok ? { ton: "ok", texte: t.claudeWeb.fini(travail(x.type)) } : { ton: "erreur", texte: t.claudeWeb.echec(travail(x.type), traduire(x.texte)) });
      if (x.ok && ouvreLaPlanche(x.type)) setVue("planche");
      charger();
      rafraichirListe();
    };
    addEventListener("ms-claude", f);
    return () => removeEventListener("ms-claude", f);
  }, [nom, charger, rafraichirListe]);

  const validation = useMemo(() => (brouillon ? schemaFilm.safeParse(brouillon) : null), [brouillon]);
  const [valide, setValide] = useState<Film | null>(null);
  useEffect(() => { if (validation?.success) setValide(validation.data); }, [validation]);
  // Aperçu : le code des scènes libres écrites, compilé dans la page par le film.
  const codes = d?.codes;
  const apercu = useMemo(() => (valide && codes ? { ...valide, scenes: valide.scenes.map((s) => (s.type === "libre" && s.fichier && codes[s.fichier] ? { ...s, code: codes[s.fichier] } : s)) } : valide), [valide, codes]);

  const filmVignettes = useFilmDesVignettes(apercu);

  // Clic dans l'aperçu (lot B3) : la scène, son champ et l'amorce de la demande, sans déplacer la tête de lecture.
  const [vise, setVise] = useState<ChampVise | null>(null);
  const inspecteur = useRef<HTMLElement>(null);
  const choisirDansApercu = (v: Vise) => { setSelection(v.scene); setOnglet("scene"); setVise({ ...v.champ }); };
  useEffect(() => {
    if (!vise) return;
    const trouve = (c: string) => inspecteur.current?.querySelector<HTMLInputElement>(`[data-champ="${c}"]`);
    // Sans champ à lui (la capture d'un site), l'élément mène à la demande.
    const el = trouve(vise.chemin) ?? trouve("demande");
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [vise]);

  // Annuler et rétablir (24/12). Un storyboard réécrit ailleurs (modèle d'IA, version reprise) vide l'historique : on
  // n'annule pas par-dessus. Notre propre enregistrement le garde.
  const [histo, setHisto] = useState<Historique<Film>>(historiqueVide);
  const dateVue = useRef(0);
  const enregistreIci = useRef(false);
  useEffect(() => {
    const date = d?.dateStoryboard ?? 0;
    if (date === dateVue.current) return;
    if (dateVue.current && !enregistreIci.current) setHisto(historiqueVide());
    dateVue.current = date;
    enregistreIci.current = false;
  }, [d?.dateStoryboard]);
  const revenir = (pas: typeof annuler) => {
    const r = !fige && brouillon && pas(histo, brouillon);
    if (!r) return;
    setHisto(r.h); setBrouillon(r.etat); setModifie(true); setMessage(null);
    setSelection((i) => Math.min(i, r.etat.scenes.length - 1));
  };

  // Enregistrement automatique (audit du 25/12) : un storyboard valide part seul après une courte pause ; plus de
  // bouton à cliquer avant chaque action. Les travaux du moteur lisent le disque : `agir` vide la file avant eux.
  const brouillonVu = useRef<Film | null>(null);
  brouillonVu.current = brouillon;
  const travailEnCours = !!d?.travail;
  // Pendant un travail qui réécrit le storyboard, les champs sont figés : la retouche serait refusée à la fin.
  const fige = reecritLeFilm(d?.travail?.type);
  const [etatSauvegarde, setEtatSauvegarde] = useState<EtatSauvegarde>("propre");
  const sauvegarde = useMemo(() => creerSauvegarde<Film>({
    delai: 900,
    change: setEtatSauvegarde,
    envoyer: async (film) => {
      const r = await api.enregistrer(nom, film, dateLue.current);
      enregistreIci.current = true;
      // Une retouche faite pendant l'envoi reste « modifiée » : elle partira à son tour.
      if (brouillonVu.current === film) {
        setModifie(false);
        if (r.ajustements.length) { setBrouillon(r.film); setMessage({ ton: "ok", texte: `${t.commun.enregistreOk} ${r.ajustements.map(traduire).join(t.commun.joindre)}` }); }
      }
      await lire(true);
    },
  }), [nom, lire]);
  useEffect(() => {
    // Pendant un travail du moteur, rien ne part : il peut réécrire le storyboard, l'envoi attend sa fin.
    if (!brouillon || !modifie || travailEnCours) return;
    if (validation?.success) sauvegarde.noter(brouillon); else sauvegarde.oublier();
  }, [brouillon, modifie, validation, sauvegarde, travailEnCours]);
  // Quitter l'éditeur ou fermer la fenêtre : ce qui attend part tout de suite.
  useEffect(() => {
    const f = () => { void sauvegarde.vider(); };
    addEventListener("pagehide", f);
    return () => { removeEventListener("pagehide", f); f(); };
  }, [sauvegarde]);
  const enregistrer = async () => {
    if (await sauvegarde.vider()) return true;
    setMessage({ ton: "erreur", texte: traduire(sauvegarde.erreur()?.message ?? "") });
    return false;
  };
  useEffect(() => {
    if (etatSauvegarde === "erreur") setMessage({ ton: "erreur", texte: traduire(sauvegarde.erreur()?.message ?? "") });
  }, [etatSauvegarde, sauvegarde]);
  const invalide = modifie && !!validation && !validation.success;

  const maj = (f: Film) => { if (fige) return; if (brouillon) setHisto(noter(histo, brouillon, Date.now())); setBrouillon(f); setModifie(true); setMessage(null); };
  const agir = async (f: () => Promise<unknown>, ok?: string) => {
    setMessage(null);
    if (!(await enregistrer())) return;
    try { await f(); if (ok) setMessage({ ton: "ok", texte: ok }); charger(); } catch (e) { setMessage({ ton: "erreur", texte: traduire((e as Error).message) }); }
  };
  // Raccourcis : Cmd+S enregistre, Cmd+Z et Maj+Cmd+Z annulent et rétablissent, Espace lit ou met en pause.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement | null;
      const quoi = e.defaultPrevented ? null : raccourci(e, cible);
      // Le lecteur a déjà son Espace quand il a le focus.
      if (!quoi || (quoi === "lecture" && (!lecteur.current || cible?.closest?.(".zone-apercu")))) return;
      e.preventDefault();
      if (quoi === "enregistrer") void enregistrer();
      if (quoi === "annuler") revenir(annuler);
      if (quoi === "retablir") revenir(retablir);
      if (quoi === "lecture") lecteur.current?.toggle();
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });

  // Zones masquées par les réseaux (lot C2) : 9:16 seulement, par-dessus l'aperçu, jamais dans le film.
  const reseauVu = reseau !== "aucun" && brouillon?.format === "9:16" ? reseau : null;
  if (!d) return <div className="studio-chargement">{t.commun.chargement}</div>;

  const scene = brouillon?.scenes[selection];
  // Défauts de mise en page par scène : seulement si le contrôle vaut pour ce qui est à l'écran.
  const lintValable = !!d.lint?.aJour && !modifie;
  const defautsDe = (i: number) => (lintValable ? (d.lint?.messages ?? []).filter((m) => m.startsWith(`scène ${i + 1} :`)).map(traduire) : []);
  const avisDe = (i: number) => (lintValable ? (d.lint?.avis ?? []).filter((m) => m.startsWith(`scène ${i + 1} :`)).map(traduire) : []);
  const selectionner = (i: number) => {
    setSelection(i);
    setOnglet("scene");
    if (valide) lecteur.current?.seekTo(departScene(valide, i));
  };
  const depart = selection > 0 && valide ? departScene(valide, selection) : undefined;
  const majScene = (s: Scene) => brouillon && maj({ ...brouillon, scenes: brouillon.scenes.map((x, j) => (j === selection ? s : x)) });
  const deplacer = (sens: -1 | 1) => {
    if (!brouillon) return;
    const scenes = [...brouillon.scenes];
    [scenes[selection], scenes[selection + sens]] = [scenes[selection + sens], scenes[selection]];
    maj({ ...brouillon, scenes });
    setSelection(selection + sens);
  };
  const ajouter = (type: Scene["type"], fichier?: string) => {
    if (!brouillon) return;
    let s = sceneParDefaut(type, d);
    if (fichier && s.type === "video") s = { ...s, fichier };
    if (fichier && s.type === "image") s = { ...s, image: fichier };
    const scenes = [...brouillon.scenes];
    const position = Math.min(selection + 1, scenes.length - (scenes.at(-1)?.type === "fin" ? 1 : 0));
    scenes.splice(position, 0, s);
    maj({ ...brouillon, scenes });
    setSelection(position);
    setOnglet("scene");
  };

  return (
    <div className="studio">
      <header className="barre-studio">
        <a href="#/" className="retour" aria-label={t.studio.retourAria}><IconeRetour /> {t.commun.projets}</a>
        <div className="titre-studio">
          <strong translate="no">{d.titre}</strong>
          {d.url ? <a href={d.url} target="_blank" rel="noreferrer">{d.url.replace(/^https?:\/\/(www\.)?/, "")}</a> : <span>{t.studio.sansSite}</span>}
        </div>
        <div className="actions-studio">
          {d.projet.marque ? <a className="meta-studio" href={`#/marques/${d.projet.marque}`}>{t.studio.marque(d.projet.marque)}</a> : null}
          <DepensesFilm key={nom} d={d} recharger={charger} />
          {/* Studio web : aucun total en argent ici, les prix se disent en unités du service. */}
          {!estWeb() && Object.keys(d.coutTotal).length && !totalDejaDit(d) ? <span className="meta-studio" title={t.studio.coutTitre}>{Object.entries(d.coutTotal).map(([dv, v]) => montant(v, dv === "EUR" ? "EUR" : "USD")).join(" + ")}</span> : null}
          {d.travail ? <span className="etat-en-cours"><span className="point" />{travail(d.travail.type)}</span> : null}
          {brouillon ? (
            <Segmente nom={t.commun.format} valeur={brouillon.format ?? "16:9"} maj={(format) => maj({ ...brouillon, format })}
              desactive={fige} options={[{ v: "16:9", l: "16:9" }, { v: "4:5", l: "4:5" }, { v: "1:1", l: "1:1" }, { v: "9:16", l: "9:16" }]} />
          ) : null}
          {brouillon ? (
            <span className="outils">
              <button type="button" className="icone" title={`${t.studio.defaire} (Cmd+Z)`} aria-label={t.studio.defaire} disabled={fige || !histo.passe.length} onClick={() => revenir(annuler)}><IconeAnnuler /></button>
              <button type="button" className="icone" title={`${t.studio.refaire} (⇧+Cmd+Z)`} aria-label={t.studio.refaire} disabled={fige || !histo.futur.length} onClick={() => revenir(retablir)}><IconeRetablir /></button>
            </span>
          ) : null}
          {etatSauvegarde === "erreur" ? <button type="button" onClick={() => void enregistrer()} title="Cmd+S">{t.commun.enregistrer}</button>
            : invalide ? <span className="etat-enregistrement erreur" role="status">{t.commun.aCorriger}</span>
            : modifie ? <span className="etat-enregistrement" role="status">{t.commun.enregistrement}</span>
            : <span className="etat-enregistre" role="status">{t.commun.enregistre}</span>}
          <button type="button" className="principal" data-visite="exporter" disabled={!brouillon} onClick={() => setOnglet("export")}><IconeExport /> {t.studio.exporter}</button>
        </div>
      </header>

      {estWeb() ? <TravailWeb /> : null}
      {message ? <div className={`bandeau ${message.ton}`} role="status"><span>{message.texte}{message.voirFilm ? <> <button type="button" className="lien" onClick={() => { setOnglet("export"); setMessage(null); }}>{t.studio.voirFilm}</button></> : null}</span><button type="button" className="lien" onClick={() => setMessage(null)}>{t.commun.fermer}</button></div> : null}

      {!brouillon ? (
        <main className="attente">
          {d.travail ? (
            <div data-visite="preparation"><h2>{t.studio.preparationTitre}</h2><p>{t.studio.preparationTexte}</p><pre>{derniere(d)}</pre></div>
          ) : (
            <div>
              <h2>{d.projet.sansSite ? t.studio.attenteSansSite : t.studio.attenteVide}</h2>
              <p>{d.projet.sansSite ? t.studio.texteSansSite : d.projet.marque ? t.studio.texteMarque : t.studio.texteEchec}</p>
              {d.projet.sansSite || d.projet.marque ? <Medias d={d} recharger={charger} agir={agir} /> : <pre lang="fr" translate="no">{d.journal.join("\n")}</pre>}
              <Reecrire d={d} agir={agir} libelle={t.studio.ecrireStoryboard} visite="ecrire-storyboard" />
            </div>
          )}
        </main>
      ) : (
        <div className="espace">
          <section className="scene-centrale">
            <div className="choix-vue">
              <Segmente nom={t.planche.vue} valeur={vue} maj={setVue} options={[{ v: "apercu", l: t.planche.apercu }, { v: "planche", l: t.planche.planche }]} />
              {vue === "apercu" && brouillon.format === "9:16" ? (
                <Segmente nom={t.zones.nom} valeur={reseau} maj={setReseau} options={[{ v: "aucun", l: t.zones.aucun }, ...RESEAUX.map((r) => ({ v: r, l: r }))]} />
              ) : null}
            </div>
            {vue === "planche" && filmVignettes ? (
              <Planche nom={nom} film={filmVignettes} scenes={brouillon.scenes} selection={selection} selectionner={selectionner} defautsDe={defautsDe}
                valider={() => { setVue("apercu"); setOnglet("export"); }} />
            ) : apercu && voirReference && d.reference ? (
              <div className="cote-a-cote">
                <Apercu ref={lecteur} nom={nom} film={apercu} depart={depart} choisir={fige ? undefined : choisirDansApercu} reseau={reseauVu} />
                <Reference nom={nom} video={d.reference.video} lecteur={lecteur} />
              </div>
            ) : apercu ? <Apercu ref={lecteur} nom={nom} film={apercu} depart={depart} choisir={fige ? undefined : choisirDansApercu} reseau={reseauVu} /> : null}
            {d.reference && vue === "apercu" ? (
              <button type="button" className="lien bascule-reference" aria-pressed={voirReference} onClick={() => setVoirReference(!voirReference)}>
                {voirReference ? t.studio.masquerReference : t.studio.voirReference}
              </button>
            ) : null}
            {validation && !validation.success ? <pre className="erreur-validation">{z.prettifyError(validation.error)}</pre> : null}
          </section>

          <aside className="inspecteur" ref={inspecteur}>
            <nav className="onglets" role="tablist">
              {ONGLETS.map((o) => (
                <button key={o} role="tab" aria-selected={onglet === o} className={onglet === o ? "actif" : ""} onClick={() => setOnglet(o)}>{t.studio.onglets[o]}</button>
              ))}
            </nav>
            <div className="contenu-onglet">
              {fige ? <p className="note-fige" role="status">{t.studio.fige(travail(d.travail!.type))}</p> : null}
              {/* L'onglet Export garde ses boutons : ils se bloquent un par un, et le téléchargement reste ouvert. */}
              <fieldset className="champs-scene" disabled={fige && onglet !== "export"}>
              {onglet === "scene" && scene ? (
                <>
                  <div className="tete-scene">
                    <h3>{nomsScenes()[scene.type]} <small>{t.studio.sceneN(selection + 1)}</small>
                      {scene.type === "libre" ? <AideBulle sujet={ta().contexte.libre.sujet}>{ta().contexte.libre.texte}</AideBulle> : null}</h3>
                    <div className="outils">
                      <button className="icone" title={t.studio.monter} aria-label={t.studio.monter} disabled={selection === 0} onClick={() => deplacer(-1)}><IconeHaut /></button>
                      <button className="icone" title={t.studio.descendre} aria-label={t.studio.descendre} disabled={selection === brouillon.scenes.length - 1} onClick={() => deplacer(1)}><IconeBas /></button>
                      <button className="icone" title={t.studio.dupliquerScene} aria-label={t.studio.dupliquerScene} onClick={() => { const scenes = [...brouillon.scenes]; scenes.splice(selection + 1, 0, structuredClone(scene)); maj({ ...brouillon, scenes }); setSelection(selection + 1); }}><IconeCopie /></button>
                      <button className="icone danger" title={t.studio.supprimerScene} aria-label={t.studio.supprimerScene} disabled={brouillon.scenes.length <= 1}
                        onClick={() => { maj({ ...brouillon, scenes: brouillon.scenes.filter((_, j) => j !== selection) }); setSelection(Math.max(0, selection - 1)); }}><IconeCorbeille /></button>
                    </div>
                  </div>
                  <Champ libelle={t.commun.duree} aide={scene.voix?.duree ? t.studio.voixDure(sec(scene.voix.duree)) : undefined}>
                    <div className="curseur-valeur">
                      <input type="range" min={1.5} max={15} step={0.1} value={scene.duree} onChange={(e) => majScene({ ...scene, duree: Number(e.target.value) } as Scene)} />
                      <span>{sec(scene.duree)} s</span>
                    </div>
                  </Champ>
                  {selection > 0 ? (
                    <Champ libelle={t.studio.transitionEntree} aide={scene.transition ? undefined : t.studio.automatiqueAvec(t.transitions[regleParPaire(brouillon.scenes[selection - 1].type, scene.type)])}>
                      <select value={scene.transition ?? ""} onChange={(e) => majScene({ ...scene, transition: (e.target.value || undefined) as Transition | undefined } as Scene)}>
                        <option value="">{t.studio.automatique}</option>
                        {TRANSITIONS.map((x) => <option key={x} value={x}>{t.transitions[x]}</option>)}
                      </select>
                    </Champ>
                  ) : null}
                  {peutPrendreUnFondFort(scene.type) ? (
                    <Champ libelle={t.studio.fondScene} aide={fondDe(scene) ? undefined : t.studio.automatiqueAvec(scenesFortes(brouillon)[selection] ? t.studio.fondFort : t.studio.fondNormal)}>
                      <select value={fondDe(scene) ?? ""} onChange={(e) => majScene({ ...scene, fond: (e.target.value || undefined) as "normal" | "fort" | undefined } as Scene)}>
                        <option value="">{t.studio.automatique}</option>
                        <option value="fort">{t.studio.fondFort}</option>
                        <option value="normal">{t.studio.fondNormal}</option>
                      </select>
                    </Champ>
                  ) : null}
                  {defautsDe(selection).length ? (
                    <div className="alerte-lint" role="note">
                      <strong>{t.studio.miseEnPage}</strong>
                      {defautsDe(selection).map((m, k) => <p key={k}>{m.replace(/^(scène \d+ : |scene \d+: )/, "")}</p>)}
                    </div>
                  ) : null}
                  {avisDe(selection).length ? (
                    <div className="alerte-lint avis" role="note">
                      <strong>{t.zones.avis}</strong>
                      {avisDe(selection).map((m, k) => <p key={k}>{m.replace(/^(scène \d+ : |scene \d+: )/, "")}</p>)}
                      <p className="aide">{t.zones.avisAide}</p>
                    </div>
                  ) : null}
                  {brouillon.bruitages ? (
                    <Champ libelle={t.studio.bruitagesScene}>
                      <select value={Array.isArray(scene.sfx) ? "liste" : scene.sfx ?? "auto"} onChange={(e) => majScene({ ...scene, sfx: e.target.value === "liste" ? scene.sfx : (e.target.value as "auto" | "aucun") } as Scene)}>
                        <option value="auto">{t.studio.automatiques}</option><option value="aucun">{t.commun.aucun}</option>
                        {Array.isArray(scene.sfx) ? <option value="liste">{t.studio.listeMain}</option> : null}
                      </select>
                    </Champ>
                  ) : null}
                  <ChampsScene s={scene} maj={majScene} d={d} />
                  {scene.type === "libre" ? <Libre d={d} s={scene} position={selection + 1} agir={agir} modifie={invalide} /> : null}
                  {scene.type === "image" || scene.type === "video" ? <Generer d={d} s={scene} position={selection + 1} agir={agir} modifie={invalide} /> : null}
                  {!estWeb() && apercu && peutVarier(brouillon.scenes, selection) ? <Accroches d={d} film={apercu} position={selection + 1} s={scene} maj={majScene} agir={agir} modifie={invalide} /> : null}
                  {scene.type !== "libre" || scene.fichier ? <Demande d={d} position={selection + 1} agir={agir} modifie={invalide} vise={vise}
                    versScene={(n) => { if (n !== selection + 1 && n <= brouillon.scenes.length) selectionner(n - 1); }} /> : null}
                  {brouillon.voixOff ? (
                    <Champ libelle={t.studio.voixOff} aide={t.studio.voixOffAide}>
                      <textarea data-champ="voix.texte" rows={3} maxLength={400} value={scene.voix?.texte ?? ""}
                        onChange={(e) => majScene({ ...scene, voix: e.target.value ? { texte: e.target.value } : undefined } as Scene)} />
                    </Champ>
                  ) : null}
                </>
              ) : null}
              {onglet === "style" ? <Style f={brouillon} film={apercu} maj={maj} d={d} agir={agir} modifie={invalide} /> : null}
              {onglet === "audio" ? <Audio f={brouillon} maj={maj} d={d} agir={agir} modifie={invalide} /> : null}
              {onglet === "medias" ? <><Medias d={d} recharger={charger} agir={agir} ajouter={ajouter} /><ImporterFacecam d={d} agir={agir} /><PoserReference d={d} agir={agir} /></> : null}
              {onglet === "export" ? <Export d={d} f={brouillon} musiques={musiques} agir={agir} modifie={invalide} /> : null}
              </fieldset>
            </div>
          </aside>

          <section className="bande" aria-label={t.studio.scenesAria} data-visite="scenes">
            <div className="bande-entete">
              <span className="rangee">
                {t.studio.nbScenes(brouillon.scenes.length, valide ? `${sec(dureeFilmImages(valide) / FPS)} s` : "…")}
                <AideBulle sujet={ta().contexte.timeline.sujet}>{ta().contexte.timeline.texte}</AideBulle>
                <EcartDuree d={d} f={valide} />
              </span>
              <span className="rangee">
                <label className="ajout-scene">
                  <IconePlus /> {t.studio.ajouterScene}
                  <select value="" disabled={fige} aria-label={t.studio.ajouterScene} onChange={(e) => e.target.value && ajouter(e.target.value as Scene["type"])}>
                    <option value="">{t.studio.ajouterScene}</option>
                    {typesDisponibles(d).map((x) => <option key={x} value={x}>{nomsScenes()[x]}</option>)}
                  </select>
                </label>
                <Controle d={d} agir={agir} modifie={invalide} />
                <Reecrire d={d} agir={agir} compact />
              </span>
            </div>
            <Timeline f={brouillon} vignettes={filmVignettes} nom={nom} fige={fige} selection={selection} selectionner={selectionner} lecteur={lecteur} defautsDe={defautsDe}
              majDuree={(i, duree) => maj({ ...brouillon, scenes: brouillon.scenes.map((x, j) => (j === i ? ({ ...x, duree } as Scene) : x)) })} />
          </section>
        </div>
      )}
    </div>
  );
}

type Agir = (f: () => Promise<unknown>, ok?: string) => Promise<void>;

// Images et plans générés (lot 5.4) : 3 candidats d'après la scène et la charte, plafond par film réglable.
function Generer({ d, s, position, agir, modifie }: { d: Detail; s: Extract<Scene, { type: "image" | "video" }>; position: number; agir: Agir; modifie: boolean }) {
  const type = s.type === "image" ? "image" : "plan";
  const candidats = d.generes[String(position - 1)];
  const actuel = s.type === "image" ? s.image : s.fichier;
  const prix = type === "image" ? 0.09 : 0.25;
  const plafond = d.plafondImages; // réglable : Réglages › Coûts
  const reste = (plafond ?? Infinity) - d.coutImages;
  const t = tx().generer;
  const image = type === "image";
  // Studio web : prix en unités du service, confirmé avant la génération ; le plafond par film reste
  // tenu (sans montant affiché).
  const credits = creditsGeneration(type, s.duree);
  // Médias payants : seulement avec un service branché (ou, hors version publique, treg) ; sinon une phrase, jamais un bouton qui échoue.
  const capacites = useCapacites();
  if (!capacites) return null;
  if (!capacites.mediasPayants) return <p className="aide">{t.sansService}</p>;
  return (
    <div className="bloc-generer">
      {estWeb() ? (
        <div className="rangee">
          <button type="button" disabled={!!d.travail || modifie || reste < prix} title={reste < prix ? t.plafondFilm : undefined}
            onClick={() => { if (confirm(tx().couts.generation(image, credits))) agir(() => api.generer(d.nom, position, type), t.lanceeCredits(image, credits)); }}>
            {t.boutonCredits(image, credits)}
          </button>
        </div>
      ) : (
        <div className="rangee">
          <button type="button" disabled={!!d.travail || modifie || reste < prix} title={reste < prix ? t.plafond(montant(plafond ?? 0, "EUR")) : undefined}
            onClick={() => agir(() => api.generer(d.nom, position, type), t.lancee(image, montant(prix, "EUR")))}>
            {t.bouton(image)}
          </button>
          <span className="aide">{t.depense(montant(d.coutImages, "EUR"), plafond === null ? null : montant(plafond, "EUR"))}</span>
        </div>
      )}
      {d.travail?.type === "génération" ? <p className="aide">{derniere(d)}</p> : null}
      {candidats?.fichiers.length ? (
        <div className="candidats" role="radiogroup" aria-label={t.candidats}>
          {candidats.fichiers.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={actuel === f} className={actuel === f ? "actif" : ""} disabled={modifie}
              onClick={() => agir(() => api.choisir(d.nom, position, f), t.choisi)}>
              {candidats.type === "image" ? <img src={`/media/${d.nom}/${f}`} alt="" /> : <video src={`/media/${d.nom}/${f}#t=1`} muted preload="metadata" />}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Film de référence (lot 5.6) : la vidéo suit l'aperçu, au même instant, pour comparer plan à plan.
function Reference({ nom, video, lecteur }: { nom: string; video: string; lecteur: React.RefObject<PlayerRef | null> }) {
  const el = useRef<HTMLVideoElement>(null);
  useImageLecteur(lecteur, (image) => {
    const v = el.current;
    if (v && Math.abs(v.currentTime - image / FPS) > 0.08) v.currentTime = Math.min(image / FPS, (v.duration || 1e6) - 0.05);
  });
  return <div className="reference"><video ref={el} src={`/media/${nom}/${video}`} muted preload="auto" aria-label={tx().reference.aria} /></div>;
}

// Prise face caméra (lot 5.7) : importée, montée sans silences, posée avant la fin du film.
function ImporterFacecam({ d, agir }: { d: Detail; agir: Agir }) {
  const t = tx().facecam;
  return (
    <>
      <h3>{t.titre}</h3>
      <p className="aide">{t.aide}</p>
      <label className="bouton">
        {t.importer}
        <input type="file" accept="video/mp4,video/quicktime,.mov,.m4v" hidden disabled={!!d.travail}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) agir(() => api.facecam(d.nom, f), estWeb() ? t.monteeWeb : t.envoyee); e.target.value = ""; }} />
      </label>
      {d.travail?.type === "face caméra" ? <p className="aide">{derniere(d)}</p> : null}
    </>
  );
}

function PoserReference({ d, agir }: { d: Detail; agir: Agir }) {
  const [lien, setLien] = useState("");
  const t = tx().reference;
  return (
    <>
      <h3>{t.titre}</h3>
      <p className="aide">{t.aide}</p>
      <div className="rangee">
        <input type="url" placeholder="https://…" value={lien} onChange={(e) => setLien(e.target.value)} aria-label={t.lienAria} />
        <button type="button" disabled={!!d.travail || !/^https?:\/\//.test(lien)} onClick={() => agir(() => api.reference(d.nom, lien.trim()), estWeb() ? t.lanceeWeb : t.lancee)}>{t.analyser}</button>
      </div>
      {estWeb() ? (
        <>
          <p className="aide">{t.importerAide}</p>
          <label className="bouton">
            {t.importer}
            <input type="file" accept="video/*" hidden disabled={!!d.travail}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) agir(() => api.reference(d.nom, f), t.importeeWeb); e.target.value = ""; }} />
          </label>
        </>
      ) : null}
      {d.travail?.type === "référence" ? <p className="aide">{derniere(d)}</p> : null}
      {d.reference?.fiche ? <details><summary>{t.fiche}</summary><pre className="fiche" translate="no">{d.reference.fiche}</pre></details> : null}
    </>
  );
}

// Doubler le film dans une autre langue (lot 3.3) : une copie traduite, avec ses voix, qui s'ouvre comme un autre film.
const LANGUES_DOUBLAGE = ["en", "es", "de", "it", "fr"];
function Doublage({ d, agir, modifie }: { d: Detail; agir: Agir; modifie: boolean }) {
  const actuelle = (d.projet as { langue?: string }).langue ?? d.etude?.langue ?? "fr";
  const choix = LANGUES_DOUBLAGE.filter((c) => c !== actuelle);
  const [langue, setLangue] = useState(choix[0]);
  const t = tx().doublage;
  return (
    <>
      <h3>{t.titre}</h3>
      <div className="rangee">
        <select value={langue} aria-label={t.aria} onChange={(e) => setLangue(e.target.value)}>
          {choix.map((c) => <option key={c} value={c}>{t.langues[c]}</option>)}
        </select>
        <button type="button" disabled={!!d.travail || modifie} onClick={() => agir(async () => {
          const r = await api.doubler(d.nom, langue);
          return r;
        }, t.lance(`${d.nom}-${langue}`))}>{t.doubler}</button>
      </div>
      {d.travail?.type === "doublage" ? <p className="aide">{derniere(d)}</p> : null}
    </>
  );
}

// Trois réécritures de l'accroche, comparées en images (lot B5). Choisir remplace les textes de la scène : une retouche
// ordinaire, enregistrée seule et annulable.
function Accroches({ d, film, position, s, maj, agir, modifie }: { d: Detail; film: Film; position: number; s: Scene; maj: (s: Scene) => void; agir: Agir; modifie: boolean }) {
  const t = tx().accroches;
  const v = variantesUtiles(d.variantes, film.scenes, position - 1);
  // Chaque relevé du film rend un objet neuf : la date dit si les variantes ont changé.
  const films = useMemo(() => (v ? [v.avant, ...v.choix].map((x) => filmDesVignettes({ ...film, scenes: [appliquerVariante(s, x)] })) : []),
    [v?.date, film.da, film.format, s.transition, (s as { fond?: string }).fond]);
  return (
    <div className="bloc-demande accroches">
      {v ? (
        <>
          <p className="libelle" id="titre-accroches">{t.titre}</p>
          <ul aria-labelledby="titre-accroches">
            {[v.avant, ...v.choix].map((x, i) => (
              <li key={`${v.date}-${i}`}>
                <button type="button" aria-pressed={memesTextes(s, x)} disabled={reecritLeFilm(d.travail?.type)}
                  onClick={() => { if (!memesTextes(s, x)) maj(i ? appliquerVariante(s, x) : { ...appliquerVariante(s, x), duree: x.duree }); }}>
                  {films[i] ? <Vignette nom={d.nom} film={films[i]} scene={0} /> : null}
                  <span>{i ? t.variante(i) : t.avant}</span>
                  <small translate="no">{resumeScene(x)}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="rangee">
        <button type="button" disabled={!!d.travail || modifie} title={modifie ? tx().demande.enregistreDabord : undefined}
          onClick={() => agir(() => api.varier(d.nom, position), t.lancee)}>{v ? t.autres : t.proposer}</button>
      </div>
      {d.travail?.type === "variantes" ? <p className="aide" aria-live="polite">{derniere(d)}</p> : <p className="aide">{t.aide}</p>}
    </div>
  );
}

// Modifier la scène en le demandant (lot 3.1) ; la dernière modification s'annule.
function Demande({ d, position, agir, modifie, vise, versScene }: { d: Detail; position: number; agir: Agir; modifie: boolean; vise: ChampVise | null; versScene: (n: number) => void }) {
  const [texte, setTexte] = useState("");
  const debut = useRef(""); // amorce posée par un clic dans l'aperçu, à compléter
  useEffect(() => {
    if (!vise) return;
    const a = amorce(vise, tx().demande.amorce);
    setTexte((x) => (!x.trim() || x === debut.current ? a : x)); // jamais par-dessus une demande commencée
    debut.current = a;
  }, [vise]);
  useEffect(() => { setTexte((x) => (x === debut.current ? "" : x)); }, [position]);
  const vide = texte.trim().length < 3 || texte.trim() === debut.current.trim();
  const enCours = d.travail?.type === "modification";
  const t = tx().demande;
  const zone = useRef<HTMLDivElement>(null);
  const reprendre = (x: DemandePassee) => {
    debut.current = "";
    versScene(x.scene);
    setTexte(x.texte);
    const champ = zone.current?.querySelector("textarea");
    champ?.scrollIntoView({ block: "center" });
    champ?.focus({ preventScroll: true });
  };
  return (
    <div className="bloc-demande" data-visite="demande" ref={zone}>
      <Champ libelle={t.libelle} aide={t.aide}>
        <textarea data-champ="demande" rows={2} maxLength={500} value={texte} onChange={(e) => setTexte(e.target.value)} />
      </Champ>
      <div className="rangee">
        <button type="button" disabled={!!d.travail || modifie || vide} title={modifie ? t.enregistreDabord : undefined}
          onClick={() => agir(async () => { await api.demander(d.nom, position, texte.trim()); setTexte(""); }, t.lancee)}>
          {t.modifier}
        </button>
        {d.historique ? (
          <button type="button" className="lien" disabled={!!d.travail || modifie} onClick={() => agir(async () => api.annuler(d.nom), t.annulee)}>
            {t.annuler}
          </button>
        ) : null}
      </div>
      {enCours ? <p className="aide" aria-live="polite">{derniere(d)}</p> : null}
      {d.demandes?.length ? (
        <details className="fil-demandes">
          <summary>{t.passees(d.demandes.length)}</summary>
          <ol>
            {d.demandes.map((x) => (
              <li key={x.date}>
                <p translate="no">{x.texte}</p>
                <span className="aide">{t.sceneEtat(x.scene, t.etats[x.etat])} · {dateCourte(x.date)}</span>
                <button type="button" className="lien" disabled={!!d.travail} onClick={() => reprendre(x)}>{t.reprendre}</button>
                {x.raison ? <span className="aide raison">{traduire(x.raison)}</span> : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

// Scène libre : écrire ou réécrire son code d'après l'intention, suivre les essais, lire le code produit.
function Libre({ d, s, position, agir, modifie }: { d: Detail; s: Extract<Scene, { type: "libre" }>; position: number; agir: Agir; modifie: boolean }) {
  const enCours = d.travail?.type === "scène libre";
  const code = s.fichier ? d.codes[s.fichier] : undefined;
  const essais = d.journal.filter((l) => /scène libre \d+/.test(l));
  const t = tx().libre;
  const capacites = useCapacites();
  return (
    <div className="bloc-libre">
      {capacites?.avertissementLibre ? <p className="aide" role="note">{capacites.avertissementLibre === "local" ? t.avertissementLocal : t.avertissementInconnu}</p> : null}
      <button type="button" disabled={!!d.travail || modifie || s.intention.trim().length < 10}
        title={modifie ? tx().demande.enregistreDabord : undefined}
        onClick={() => agir(() => api.ecrireLibre(d.nom, position, s.intention), t.lancee)}>
        {s.fichier ? t.regenerer : t.ecrire}
      </button>
      {s.fichier && !s.bibliotheque ? (
        <button type="button" className="lien" disabled={!!d.travail || modifie}
          onClick={() => agir(() => api.garderBibliotheque(d.nom, position), t.garderLance)}>
          {t.garder}
        </button>
      ) : null}
      {s.bibliotheque ? <p className="aide">{t.deBibliotheque(s.bibliotheque)}</p> : null}
      {modifie ? <p className="aide">{t.enregistrePuis}</p> : null}
      {enCours || essais.length ? (
        <ol className="essais" aria-live="polite">
          {(enCours ? d.journal : essais).slice(-5).map((l, k) => <li key={k}><Ligne texte={l.trim()} /></li>)}
        </ol>
      ) : null}
      {code ? (
        <details className="code-libre">
          <summary>{t.code(s.fichier!)}</summary>
          <pre>{code}</pre>
        </details>
      ) : null}
    </div>
  );
}

// État du contrôle de mise en page et bouton pour le relancer (une image par scène, quelques secondes).
function Controle({ d, agir, modifie }: { d: Detail; agir: Agir; modifie: boolean }) {
  const enCours = d.travail?.type === "contrôle";
  const n = d.lint?.messages.length ?? 0;
  const t = tx().controle;
  const etat = enCours ? t.enCours : modifie ? t.enregistrePour : !d.lint?.aJour ? t.nonControle : n ? t.defauts(n) : t.verifiee;
  return (
    <button type="button" className={`lien ${d.lint?.aJour && n && !modifie ? "lint-ko" : ""}`} disabled={!!d.travail || modifie}
      title={t.titre} onClick={() => agir(() => api.controler(d.nom))}>
      {etat}
    </button>
  );
}

function Reecrire({ d, agir, compact, libelle, visite }: { d: Detail; agir: Agir; compact?: boolean; libelle?: string; visite?: string }) {
  const [ouvert, setOuvert] = useState(!compact);
  const [brief, setBrief] = useState(d.projet.brief ?? "");
  const t = tx();
  if (!ouvert) return <button type="button" className="lien" onClick={() => setOuvert(true)}><IconePlume /> {t.reecrire.ouvrir}</button>;
  return (
    <div className={compact ? "reecrire flottant" : "reecrire"}>
      <textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={t.reecrire.placeholder} />
      <div className="rangee">
        <button type="button" className="principal" data-visite={visite} disabled={!!d.travail} onClick={() => { agir(() => api.regenerer(d.nom, brief)); if (compact) setOuvert(false); }}>{libelle ?? t.reecrire.tout}</button>
        {compact ? <button type="button" className="lien" onClick={() => setOuvert(false)}>{t.commun.annuler}</button> : null}
      </div>
      {compact ? <p className="aide">{t.reecrire.aide}</p> : null}
    </div>
  );
}

const fondDe = (s: Scene) => (s as { fond?: "normal" | "fort" }).fond;

// Trois directions visuelles, comparées en images (lot B2), à la demande seulement. En choisir une est une retouche du
// style, enregistrée seule et annulable.
function DirectionsVisuelles({ f, film, maj, d, agir, modifie }: { f: Film; film: Film; maj: (f: Film) => void; d: Detail; agir: Agir; modifie: boolean }) {
  const t = tx().directions;
  const v = d.directions;
  const temoins = scenesTemoins(film.scenes);
  const choix = useMemo(() => (v ? [{ nom: "", raison: "", style: v.avant }, ...v.choix] : []), [v?.date]);
  const films = useMemo(() => choix.map((x) => filmDesVignettes({ ...film, da: appliquerStyle(film.da, x.style) })), [choix, film]);
  return (
    <div className="bloc-demande accroches directions">
      <h3 id="titre-directions">{t.titre}</h3>
      {v ? (
        <ul aria-labelledby="titre-directions">
          {choix.map((x, i) => (
            <li key={`${v.date}-${i}`}>
              <button type="button" aria-pressed={memeStyle(f.da, x.style)} disabled={reecritLeFilm(d.travail?.type)}
                onClick={() => { if (!memeStyle(f.da, x.style)) maj({ ...f, da: appliquerStyle(f.da, x.style) }); }}>
                {temoins.map((k) => <Vignette key={k} nom={d.nom} film={films[i]} scene={k} />)}
                <span translate={i ? "no" : undefined}>{i ? x.nom : t.avant}</span>
                <span className="nuancier" aria-hidden="true">{[x.style.fond, x.style.texte, ...new Set([x.style.accent, ...(x.style.palette ?? [])])].slice(0, 6).map((c, k) => <i key={k} style={{ background: c }} />)}</span>
                <small translate="no">{x.style.police?.famille ?? tx().commun.aucune}{x.raison ? ` · ${x.raison}` : ""}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="rangee">
        <button type="button" disabled={!!d.travail || modifie} title={modifie ? tx().demande.enregistreDabord : undefined}
          onClick={() => agir(() => api.diriger(d.nom), t.lancee)}>{v ? t.autres : t.proposer}</button>
      </div>
      {d.travail?.type === "directions" ? <p className="aide" aria-live="polite">{derniere(d)}</p> : <p className="aide">{t.aide}</p>}
    </div>
  );
}

function Style({ f, film, maj, d, agir, modifie }: { f: Film; film: Film | null; maj: (f: Film) => void; d: Detail; agir: Agir; modifie: boolean }) {
  const t = tx().style;
  const couleur = (cle: "fond" | "texte" | "accent", libelle: string) => (
    <label className="couleur">
      <input type="color" value={f.da[cle]} onChange={(e) => maj({ ...f, da: { ...f.da, [cle]: e.target.value } })} />
      <span>{libelle}</span><code>{f.da[cle]}</code>
    </label>
  );
  return (
    <>
      <h3>{t.couleurs} <AideBulle sujet={ta().contexte.style.sujet}>{ta().contexte.style.texte}</AideBulle></h3>
      <div className="couleurs">{couleur("fond", t.fond)}{couleur("texte", t.texte)}{couleur("accent", t.accent)}</div>
      {d.etude?.palette ? <button type="button" className="lien" onClick={() => maj({ ...f, da: { ...f.da, ...d.etude!.palette } })}>{t.reprendre}</button> : null}
      {!estWeb() && film ? <DirectionsVisuelles f={f} film={film} maj={maj} d={d} agir={agir} modifie={modifie} /> : null}
      <h3>{t.tempsForts}</h3>
      <label className="interrupteur">
        <input type="checkbox" checked={f.tempsForts !== false} onChange={(e) => maj({ ...f, tempsForts: e.target.checked ? undefined : false })} />
        <span>{t.tempsFortsTexte}</span>
      </label>
      <h3>{t.appareils}</h3>
      <Segmente nom={t.appareils} valeur={f.maquettes} maj={(maquettes) => maj({ ...f, maquettes })} options={[{ v: "plat", l: t.aPlat }, { v: "3d", l: t.en3d }]} />
      <h3>{tx().commun.logo}</h3>
      <div className="logo-ligne">
        {f.da.logo ? <img src={`/media/${d.nom}/${f.da.logo}?v=${d.modifie}`} alt={tx().commun.logo} className="logo-apercu" /> : <span className="aide">{t.aucunLogo}</span>}
        <label className="bouton"><IconeEnvoi /> {t.remplacer}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) agir(async () => { const r = await api.envoyerFichier(d.nom, x, "logo"); maj({ ...f, da: { ...f.da, logo: r.chemin, logoFond: null } }); }, t.logoRemplace); e.target.value = ""; }} />
        </label>
        {f.da.logo ? <label className="interrupteur"><input type="checkbox" checked={!!f.da.logoFond} onChange={(e) => maj({ ...f, da: { ...f.da, logoFond: e.target.checked ? f.da.texte : null } })} /><span>{t.pastille}</span></label> : null}
      </div>
      <h3>{t.police}</h3>
      <p className="aide">{f.da.police?.famille ?? tx().commun.aucune}{d.etude?.policeSource === "site" ? t.repriseSite : d.etude?.policeSource === "repli" ? t.repli : ""}</p>
    </>
  );
}

function Audio({ f, maj, d, agir, modifie }: { f: Film; maj: (f: Film) => void; d: Detail; agir: Agir; modifie: boolean }) {
  const [voix, setVoix] = useState<Voix | null>(null);
  useEffect(() => { api.listeVoix().then(setVoix).catch(() => {}); }, []);
  const valeur = f.voixOff ? `${f.voixOff.moteur}:${f.voixOff.voix}` : "";
  const valeurVoix = valeur;
  const parlees = f.scenes.filter((s) => s.voix?.texte).length;
  const pretes = f.scenes.filter((s) => s.voix?.fichier).length;
  const t = tx().audio;
  return (
    <>
      <h3>{t.voixOff}</h3>
      <label className="interrupteur">
        <input type="checkbox" checked={!!f.voixOff} onChange={(e) => maj({ ...f, voixOff: e.target.checked ? (voix?.defaut ?? { moteur: "mac", voix: "Thomas" }) as NonNullable<Film["voixOff"]> : null })} />
        <span>{t.interrupteur}</span>
      </label>
      {f.voixOff ? (
        <>
          <Champ libelle={tx().commun.voix}>
            <select value={valeur} onChange={(e) => { const [moteur, ...n] = e.target.value.split(":"); maj({ ...f, voixOff: { moteur: moteur as NonNullable<Film["voixOff"]>["moteur"], voix: n.join(":") } }); }}>
              {!voix ? <option value={valeurVoix}>{t.chargementVoix}</option> : null}
              {voix?.mac.length ? <optgroup label={t.voixMacFr}>{voix.mac.filter((v) => v.langue === "fr_FR").map((v) => <option key={v.nom} value={`mac:${v.nom}`} translate="no">{v.nom}</option>)}</optgroup> : null}
              {voix?.elevenlabs.length ? <optgroup label="ElevenLabs">{voix.elevenlabs.map((v) => <option key={v.id} value={`elevenlabs:${v.id}`} translate="no">{v.nom}</option>)}</optgroup> : null}
              {voix?.mac.length ? <optgroup label={t.autresLangues}>{voix.mac.filter((v) => v.langue !== "fr_FR").map((v) => <option key={`${v.nom}${v.langue}`} value={`mac:${v.nom}`} translate="no">{v.nom} ({v.langue})</option>)}</optgroup> : null}
              {voix && voix.gratuite !== undefined ? <option value="gratuite:defaut" disabled={!voix.gratuite}>{t.voixGratuite(!!voix.gratuite)}</option> : null}
              {voix && valeur && ![...voix.mac.map((v) => `mac:${v.nom}`), ...voix.elevenlabs.map((v) => `elevenlabs:${v.id}`), "gratuite:defaut"].includes(valeur) ? <option value={valeur}>{t.indisponibleIci(f.voixOff.voix)}</option> : null}
            </select>
          </Champ>
          {estWeb() && voix && !voix.service ? <p className="aide">{t.sansService(!!voix.gratuite)}</p> : null}
          <p className="aide">{t.resume(parlees, pretes)}</p>
          <button type="button" disabled={!!d.travail || modifie || parlees === 0} title={modifie ? t.enregistreDabord : undefined}
            onClick={() => agir(() => api.voix(d.nom, f.voixOff), estWeb() ? t.genereesWeb(!!f.sousTitres) : t.lancee)}><IconeMicro /> {t.generer}</button>
          <label className="interrupteur">
            <input type="checkbox" checked={!!f.sousTitres} onChange={(e) => maj({ ...f, sousTitres: e.target.checked })} />
            <span>{t.sousTitres}</span>
          </label>
          {f.sousTitres && pretes && !f.scenes.some((s) => s.voix?.mots?.length) ? <p className="aide">{t.sousTitresApres}</p> : null}
        </>
      ) : null}
      <h3>{t.bruitages}</h3>
      <label className="interrupteur">
        <input type="checkbox" checked={!!f.bruitages} onChange={(e) => maj({ ...f, bruitages: e.target.checked })} />
        <span>{t.bruitagesTexte}</span>
      </label>
      <h3>{t.musique}</h3>
      <p className="aide">{t.musiqueAide}</p>
    </>
  );
}

function Medias({ d, recharger, agir, ajouter }: { d: Detail; recharger: () => void; agir: Agir; ajouter?: (t: Scene["type"], f?: string) => void }) {
  const [duree, setDuree] = useState(12);
  void recharger;
  const t = tx().mediasFilm;
  return (
    <>
      <h3>{t.images}</h3>
      <div className="grille-medias">
        {(d.etude?.images ?? []).map((im) => (
          <figure key={im.image}>
            <img src={`/media/${d.nom}/${im.image}`} alt={im.alt} loading="lazy" />
            {ajouter ? <button type="button" className="lien" onClick={() => ajouter("image", im.image)}>{t.ajouterAuFilm}</button> : null}
          </figure>
        ))}
        <label className="depot">
          <IconeEnvoi /><span>{t.ajouterImages}</span>
          <input type="file" multiple accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) agir(async () => { for (const x of fs) await api.envoyerFichier(d.nom, x, "image"); }, t.imagesAjoutees(fs.length)); e.target.value = ""; }} />
        </label>
      </div>
      {d.projet.sansSite ? (
        <label className="bouton"><IconeEnvoi /> {tx().commun.logo}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) agir(() => api.envoyerFichier(d.nom, x, "logo"), t.logoAjoute); e.target.value = ""; }} />
        </label>
      ) : null}
      {ajouter ? (
        <>
          <h3>{t.videos}</h3>
          <div className="rangee">
            <label className="champ etroit"><span className="libelle">{tx().commun.duree}</span>
              <select value={duree} onChange={(e) => setDuree(Number(e.target.value))}>{[8, 12, 20, 30].map((n) => <option key={n} value={n}>{n} s</option>)}</select>
            </label>
          </div>
          {estWeb() ? <EnregistrerWeb nom={d.nom} duree={duree} desactive={!!d.travail} fini={(texte, echec) => agir(async () => { if (echec) throw new Error(texte); }, texte)} /> : null}
          <div className="actions-medias">
            {/* Visite filmée : moteur local, ou service (Browser Run) dans le studio web (lot W5). */}
            <button type="button" disabled={!!d.travail || !d.etude?.captures} onClick={() => agir(() => api.visite(d.nom, duree), t.visite)}><IconeGlobe /> {t.filmer}</button>
            {estWeb() ? null : <>
              <button type="button" disabled={!!d.travail} onClick={() => agir(() => api.ecran(d.nom, duree), t.ecranLance)} title={t.ecranTitre}><IconeEcran /> {t.ecran}</button>
            </>}
            <label className="bouton"><IconeCamera /> {tx().commun.importer}
              <input type="file" accept="video/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) agir(() => api.importerVideo(d.nom, x), t.videoImportee); e.target.value = ""; }} />
            </label>
          </div>
          {d.videos.length ? (
            <ul className="liste-videos">
              {d.videos.map((v) => (
                <li key={v}>
                  <video src={`/media/${d.nom}/${v}`} muted preload="metadata" />
                  <span>{v.replace("videos/", "")}</span>
                  <button type="button" className="lien" onClick={() => ajouter("video", v)}>{t.ajouterAuFilm}</button>
                </li>
              ))}
            </ul>
          ) : <p className="aide">{t.aideVideo}</p>}
        </>
      ) : null}
    </>
  );
}

// Pack de lancement (lot C1) : de quoi publier, tiré du film rendu.
function PackLancement({ d, agir }: { d: Detail; agir: Agir }) {
  const t = tx().pack;
  const p = d.pack;
  const [post, setPost] = useState(p?.post ?? "");
  useEffect(() => { setPost(p?.post ?? ""); }, [p?.date]);
  const media = (f: string) => `/media/${d.nom}/${f}?v=${Date.parse(p?.date ?? "")}`;
  return (
    <section className="pack" aria-labelledby="titre-pack">
      <h3 id="titre-pack">{t.titre}</h3>
      {p ? (
        <>
          {p.perime ? <p className="aide">{t.perime}</p> : null}
          <div className="pack-images">
            <a href={media(p.gif)} download={`${d.nom}.gif`} title={t.gif}><img src={media(p.gif)} alt={t.gif} /></a>
            {p.images.map((x, i) => <a key={x} href={media(x)} download={`${d.nom}-scene-${i + 1}.png`} title={t.image(i + 1)}><img src={media(x)} alt={t.image(i + 1)} loading="lazy" /></a>)}
          </div>
          {p.post ? (
            <Champ libelle={t.post} aide={t.postAide}>
              <textarea rows={7} value={post} onChange={(e) => setPost(e.target.value)} />
            </Champ>
          ) : <p className="aide">{t.sansPost(traduire(p.raisonPost ?? ""))}</p>}
          <div className="rangee">
            {p.post ? <button type="button" onClick={() => agir(() => navigator.clipboard.writeText(post), t.copie)}>{t.copier}</button> : null}
            <button type="button" onClick={() => agir(() => api.telechargerPack(d.nom))}><IconeExport /> {t.telecharger}</button>
            <button type="button" className="lien" disabled={!!d.travail} onClick={() => agir(() => api.preparerPack(d.nom), t.lance)}>{t.refaire}</button>
          </div>
        </>
      ) : (
        <>
          <p className="aide">{t.aide}</p>
          <button type="button" disabled={!!d.travail} onClick={() => agir(() => api.preparerPack(d.nom), t.lance)}>{t.preparer}</button>
        </>
      )}
      {d.travail?.type === "pack" ? <p className="aide" aria-live="polite">{derniere(d)}</p> : null}
    </section>
  );
}

// Structure du film gardée comme modèle, à reprendre dans « Nouveau film » (lot C3).
function GarderModele({ d, agir, modifie }: { d: Detail; agir: Agir; modifie: boolean }) {
  const t = tx().modelePerso;
  const [nom, setNom] = useState("");
  const [garde, setGarde] = useState(""); // confirmé ici : sur téléphone, le bandeau du haut est hors de l'écran
  const propre = nom.trim();
  return (
    <details className="scene-seule garder-modele">
      <summary>{t.titre}</summary>
      <form onSubmit={(e) => { e.preventDefault(); agir(async () => { await api.garderModele(d.nom, propre); setGarde(propre); setNom(""); }); }}>
        <Champ libelle={t.nom} aide={t.aide}>
          <input required maxLength={60} placeholder={t.placeholder} value={nom} onChange={(e) => setNom(e.target.value)} />
        </Champ>
        <button type="submit" disabled={!propre || modifie}>{modifie ? tx().export.enregistreAvant : t.garder}</button>
        {garde ? <p className="aide" role="status">{t.garde(garde)} <a href="#/nouveau">{tx().accueil.nouveauFilm}</a></p> : null}
      </form>
    </details>
  );
}

// Une scène sortie seule, en MP4 ou en WebM transparent à poser sur un autre montage (lot C1).
function SceneSeule({ d, f, agir, modifie }: { d: Detail; f: Film; agir: Agir; modifie: boolean }) {
  const t = tx().sceneSeule;
  const [n, setN] = useState(1);
  const [webm, setWebm] = useState(false);
  const position = Math.min(n, f.scenes.length);
  return (
    <details className="scene-seule" open={d.scenesSeules?.length ? true : undefined}>
      <summary>{t.titre}</summary>
      <Champ libelle={t.scene}>
        <select value={position} onChange={(e) => setN(Number(e.target.value))}>
          {f.scenes.map((s, i) => <option key={i} value={i + 1}>{i + 1}. {nomsScenes()[s.type]}</option>)}
        </select>
      </Champ>
      <Segmente nom={t.fichier} valeur={webm ? "webm" : "mp4"} maj={(v) => setWebm(v === "webm")} options={[{ v: "mp4", l: "MP4" }, { v: "webm", l: t.transparent }]} />
      <p className="aide">{webm ? t.aideWebm : t.aideMp4}</p>
      <button type="button" disabled={!!d.travail || modifie} onClick={() => agir(() => api.exporterScene(d.nom, position, webm), t.lancee)}>{t.exporter}</button>
      {d.travail?.type === "export" ? <p className="aide" aria-live="polite">{derniere(d)}</p> : null}
      {d.scenesSeules?.length ? (
        <ul className="exports-formats" aria-label={t.titre}>
          {d.scenesSeules.map((x) => {
            const [, k, ext] = x.fichier.match(/scene-(\d+)\.(\w+)$/)!;
            return <li key={x.fichier}><a href={`/media/${d.nom}/${x.fichier}?v=${Date.parse(x.date)}`} download={`${d.nom}-scene-${k}.${ext}`}>{t.nom(Number(k), ext === "webm")}</a> <span className="aide">{dateCourte(x.date)}</span></li>;
          })}
        </ul>
      ) : null}
    </details>
  );
}

function Export({ d, f, musiques, agir, modifie }: { d: Detail; f: Film; musiques: Record<string, Musique>; agir: Agir; modifie: boolean }) {
  const [musique, setMusique] = useState(f.musique ? Object.entries(musiques).find(([, m]) => m.credit === f.musique?.credit)?.[0] ?? "" : "");
  const enCours = d.travail?.type === "rendu";
  const [qualite, setQualite] = useState(d.rendu?.qualite ?? "1080p");
  const [progresWeb, setProgresWeb] = useState<{ etape: string; progression: number } | null>(null);
  // Décochée à chaque ouverture : jamais par défaut (décision d'Alexis du 8/12).
  const maximale = useMemo(() => etatQualiteMaximaleIci(estWeb()), []);
  const capacites = useCapacites();
  const [qualiteMaximale, setQualiteMaximale] = useState(maximale.parDefaut);
  const t = tx().export;
  useEffect(() => {
    const f = (e: Event) => setProgresWeb((e as CustomEvent).detail);
    addEventListener("ms-rendu", f);
    return () => removeEventListener("ms-rendu", f);
  }, []);
  return (
    <>
      {d.etat === "film" && !enCours ? (
        <div className="resultat en-tete">
          <h3>{t.tonFilm}</h3>
          <video src={`/media/${d.nom}/film.mp4?v=${d.modifie}#t=1.5`} controls preload="metadata" />
          <a className="bouton" data-visite="telecharger" href={`/media/${d.nom}/film.mp4`} download={`${d.nom}.mp4`} onClick={estWeb() ? (e) => { e.preventDefault(); agir(() => api.telecharger(`/media/${d.nom}/film.mp4`, `${d.nom}.mp4`)); } : undefined}><IconeExport /> {t.telecharger}{d.rendu?.format ? ` (${d.rendu.format}${d.rendu.qualite ? `, ${d.rendu.qualite === "4k" ? "4K" : d.rendu.qualite}` : ""})` : ""}</a>
          {d.exports?.length && !estWeb() ? (
            <>
            <p className="aide">{d.exportsPerimes ? t.formatsPerimes : t.autresFormats}</p>
            <ul className="exports-formats" aria-label={t.tousFormats}>
              {d.exports.map((e) => (
                <li key={e.format}><a href={`/media/${d.nom}/${e.fichier}?v=${d.modifie}`} download={`${d.nom}-${e.format.replace(":", "x")}.mp4`}>{e.format}</a> <span className="aide">{t.poids((e.octets / 1e6).toLocaleString(langue(), { maximumFractionDigits: 1 }))}</span></li>
              ))}
            </ul>
            </>
          ) : null}
          {d.rendu?.format && d.rendu.format !== f.format ? <p className="aide">{t.autreFormat(d.rendu.format, f.format)}</p> : null}
          <p className="aide">{d.rendu ? t.renduEn(d.rendu.secondesDeCalcul ?? "") : ""}{d.rendu?.son ? t.son(d.rendu.son.integre) : ""}</p>
          {d.rendu?.credit ? <p className="credit">{t.credit(credit(d.rendu.credit))}</p> : null}
          {d.rendu?.problemes.length ? <p className="erreur">{d.rendu.problemes.map(traduire).join(tx().commun.joindre)}</p> : null}
        </div>
      ) : null}
      {d.etat === "film" && !enCours && !estWeb() ? <PackLancement d={d} agir={agir} /> : null}
      <h3>{t.qualite}</h3>
      <Segmente nom={t.qualite} valeur={qualite} maj={setQualite}
        options={[{ v: "720p", l: "720p" }, { v: "1080p", l: "1080p" }, { v: "4k", l: "4K" }]} />
      <p className="aide">{qualite === "4k" ? t.aide4k : qualite === "720p" ? t.aide720 : t.aide1080}</p>
      <label className="case" title={t.explicationMax(maximale)}>
        <input type="checkbox" checked={qualiteMaximale && maximale.disponible} disabled={!maximale.disponible} onChange={(e) => setQualiteMaximale(e.target.checked)} />
        {t.qualiteMax}
      </label>
      <p className="aide">{t.explicationMax(maximale)}</p>
      <Doublage d={d} agir={agir} modifie={modifie} />
      <h3>{t.musique}</h3>
      <div className="liste-choix" role="radiogroup" aria-label={t.musique}>
        {[["", { titre: t.sansMusique, caractere: "", credit: "", fichier: "" }] as const,
          ...(capacites?.mediasPayants ? [["generee", { titre: t.musiqueOriginale, caractere: estWeb() ? tx().couts.originaleDetail(creditsMusique()) : t.originaleDetail, credit: "", fichier: "" }] as const] : []),
          ...Object.entries(musiques).map(([k, m]) => [k, { ...m, caractere: tx().musiques[k] ?? m.caractere }] as const)].map(([k, m]) => (
          <button key={k} type="button" role="radio" aria-checked={musique === k} className={musique === k ? "actif" : ""} onClick={() => setMusique(k)}>
            <strong>{m.titre}</strong>{m.caractere ? <small>{m.caractere}</small> : null}
          </button>
        ))}
      </div>
      <p className="aide">{t.formatDuree(f.format ?? "16:9", sec(dureeFilmImages(f) / FPS))}</p>
      <button type="button" className="principal grand" data-visite="rendre" disabled={!!d.travail || modifie || !!progresWeb} onClick={() => agir(() => api.rendre(d.nom, musique, f.format, qualite, qualiteMaximale && maximale.disponible), estWeb() ? t.renduWeb : t.renduLance)}>
        <IconeExport /> {enCours || progresWeb ? t.enCours : modifie ? t.enregistreAvant : t.rendre}
      </button>
      {estWeb() ? null : (
        <>
          <button type="button" className="second-export" disabled={!!d.travail || modifie} title={t.tousFormatsAide} onClick={() => agir(() => api.rendreTousFormats(d.nom, musique, qualite), t.tousFormatsLance)}><IconeExport /> {t.tousFormats}</button>
        </>
      )}
      {estWeb() ? null : <SceneSeule d={d} f={f} agir={agir} modifie={modifie} />}
      {estWeb() ? null : <GarderModele d={d} agir={agir} modifie={modifie} />}
      {progresWeb ? <p className="aide" role="status">{t.progresWeb(travail(progresWeb.etape), Math.round(progresWeb.progression * 100))}</p> : null}
      <button type="button" className="second-export" onClick={() => agir(() => api.exporter(d.nom))}><IconeExport /> {t.exporterProjet}</button>
      {d.sousTitres?.length ? (
        <p className="aide">{t.sousTitres} {d.sousTitres.map((c) => (
          <button key={c} type="button" className="lien" onClick={() => agir(() => api.telecharger(`/media/${d.nom}/${c}`, `${d.nom}.${c.split(".").pop()}`))}>{c.split(".").pop()!.toUpperCase()}</button>
        ))}</p>
      ) : null}
      {enCours ? <p className="aide">{derniere(d)}</p> : null}
      {d.versions.length > 1 ? (
        <>
          <h3>{t.versions}</h3>
          <ol className="versions">
            {d.versions.map((v, k) => (
              <li key={v.n}>
                <a href={`/media/${d.nom}/rendus/v${v.n}/film.mp4`} target="_blank" rel="noreferrer">v{v.n}</a>
                <span className="aide">{dateCourte(v.date)} · {v.format}{v.qualite ? ` · ${v.qualite}` : ""}</span>
                {k > 0 ? <button type="button" className="lien" disabled={!!d.travail || modifie} onClick={() => agir(() => api.revenir(d.nom, v.n), t.revenu(v.n))}>{t.revenir}</button> : <span className="aide">{t.derniere}</span>}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
}

// Durée obtenue loin de la durée demandée à la création : dit à côté du total, avec la raison (prise en main).
function EcartDuree({ d, f }: { d: Detail; f: Film | null }) {
  if (!f) return null;
  const e = ecartDuree((d.projet as { duree?: unknown }).duree, dureeFilmImages(f) / FPS, !!f.voixOff);
  if (!e) return null;
  const a = ta().contexte.duree;
  const dem = sec(e.demandee);
  return (
    <AideBulle sujet={a.sujet} libelle={a.demandee(dem)}>{e.sens === "plus" ? a.plus(dem, e.raison) : a.moins(dem, e.raison)}</AideBulle>
  );
}

// Studio web (lot W6) : avancement des voix, de whisper et de la face caméra, faits dans la page.
function TravailWeb() {
  const [p, setP] = useState<{ etape: string; progression: number } | null>(null);
  useEffect(() => {
    const f = (e: Event) => setP((e as CustomEvent).detail);
    addEventListener("ms-voix", f);
    return () => removeEventListener("ms-voix", f);
  }, []);
  return p ? <div className="bandeau ok" role="status">{tx().web.travail(travail(p.etape), p.progression ? Math.round(p.progression * 100) : null)}</div> : null;
}

function IconeMicro() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="6" y="2.5" width="4" height="7" rx="2" /><path d="M4 8a4 4 0 0 0 8 0M8 12v1.5" /></svg>;
}
