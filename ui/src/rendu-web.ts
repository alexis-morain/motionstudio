// Rendu d'un projet web (lot W3, retour du checker) : la page du studio lit le projet dans OPFS et prépare le film
// (pur, sans exécuter le code des scènes libres), puis le rendu se fait dans un cadre isolé : la page de rendu
// (`/rendu/?isole=1`) dans une iframe `sandbox="allow-scripts"`, sans origine, qui n'atteint ni OPFS, ni le stockage
// local (session de la sauvegarde), ni l'API du service worker (src/web/protocole-rendu.ts). Le MP4 revient en données ;
// film.mp4, rendu.json et version sont enregistrés dans OPFS puis sauvegardés. Progression : événement `ms-rendu`.
import { preparerRenduWeb } from "../../src/film/preparation";
import { dureeFilmImages, FPS } from "../../src/film/schema";
import { dimensionsRendues } from "../../src/rendu/qualite";
import { stockageOpfs } from "../../src/stockage/opfs";
import { enregistrerRendu } from "../../src/stockage/projets";
import { lireJson, lireTexte } from "../../src/stockage/stockage";
import { creditsFilm } from "../../src/film/credits";
import { origineDuCadre, CHEMIN_RENDU_ISOLE, DELAI_PRET_MS, DELAI_SANS_PROGRES_MS, delaiGlobalMs, lireDuRendu, tirerJeton, videoPlausible, type DemandeIsolee, type DuRendu, type VersRendu } from "../../src/web/protocole-rendu";
import { ecrireSousTitresWeb, genererVoixWeb } from "./voix-web";
import { voixAFaireProjet } from "../../src/voix/voix-projet";
import lexique from "../../src/voix/prononciation.txt?raw";
import { preparerFilm } from "../../src/film/preparation";
import { lireReglageSauvegarde, programmerSauvegarde } from "./web";
import { appliquerForfait, decisionForfait } from "../../src/forfait/decision";
import { controlerFiligraneWeb, incrusterFiligraneWeb } from "./controle-filigrane";
import type { QualiteFilm } from "../../src/forfait/limites";
import { fichiersDuFilm } from "../../src/film/preparation";
import { controlesParScene } from "../../src/film/mise-en-page";
import { messagesLint, rassemblerMesures, type LintScene } from "../../src/film/lint-commun";
import { ecrireLintProjet } from "../../src/stockage/lint-projet";
import { avecTravail } from "../../src/web/projet-web";
import type { Film } from "../../src/film/schema";
import { tx } from "./i18n";

export type ProgresRendu = { nom: string; etape: string; progression: number };
const signaler = (p: ProgresRendu | null) => dispatchEvent(new CustomEvent("ms-rendu", { detail: p }));

type Forfait = { nom: string; filigrane: boolean; raison: string; notes: string[] };
async function demande(nom: string, qualite: string, captureHtml: boolean): Promise<{ d: DemandeIsolee; film: Awaited<ReturnType<typeof preparerRenduWeb>>["film"]; forfait: Forfait }> {
  const s = stockageOpfs();
  const lire = { texte: (c: string) => lireTexte(s, nom, c) };
  const base = new URL("./bruitages/", location.href).href;
  const catalogue = await fetch(`${base}bruitages.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const p = await preparerRenduWeb(lire, catalogue);
  // Projet libre : la décision est toujours « sans filigrane, sans limite » ; aucun service n'est consulté.
  const decision = await decisionForfait();
  const a = appliquerForfait(decision.limites, { format: p.film.format, qualite: qualite as QualiteFilm, duree: dureeFilmImages(p.film) / FPS, captureHtml });
  if (a.refus.length) throw new Error(`refusé par le forfait : ${a.refus.join(" ; ")}`);
  const forfait: Forfait = { nom: decision.limites.forfait, filigrane: decision.filigrane, raison: decision.raison, notes: a.notes };
  const textes: Record<string, string> = { "storyboard.json": (await lire.texte("storyboard.json"))! };
  for (const sc of p.film.scenes) {
    if (sc.type === "libre" && sc.fichier && sc.code !== undefined) textes[sc.fichier] = sc.code;
    if (sc.type === "video") { const t = await lire.texte(sc.fichier.replace(/\.mp4$/, ".clics.json")); if (t !== null) textes[sc.fichier.replace(/\.mp4$/, ".clics.json")] = t; }
  }
  const fichiers: Record<string, ArrayBuffer> = {};
  for (const c of p.fichiers) {
    const b = await s.lire(nom, c);
    if (!b) throw new Error(`fichier introuvable : « ${c} »`);
    fichiers[c] = await b.arrayBuffer();
  }
  const bruitages: Record<string, ArrayBuffer> = {};
  for (const f of new Set(p.pistes.map((x) => x.fichier))) {
    const r = await fetch(base + encodeURIComponent(f));
    if (!r.ok) throw new Error(`bruitage introuvable : « ${f} »`);
    bruitages[f] = await r.arrayBuffer();
  }
  return { d: { jeton: tirerJeton(), textes, fichiers, bruitages, catalogue, qualite: a.qualite, captureHtml, durcir: decision.filigrane }, film: p.film, forfait };
}

// Rend dans le cadre isolé ; le cadre est retiré à la fin, quoi qu'il arrive. Garde-fous (second retour du checker) :
// « fini » accepté avec le jeton de la demande et une vidéo MP4 plausible seulement ; cadre qui se recharge (navigation)
// détruit ; rendu sans progression pendant 30 s ou plus long que le délai global : échec clair.
function rendreDansLeCadre(d: DemandeIsolee, secondesDeFilm: number, suivre: (m: Extract<DuRendu, { ms: "progres" }>) => void): Promise<Extract<DuRendu, { ms: "fini" }>> {
  return travailDansLeCadre({ ms: "rendre", demande: d }, [...Object.values(d.fichiers), ...Object.values(d.bruitages)], secondesDeFilm, suivre,
    (m) => (m.ms === "fini" && m.jeton === d.jeton && videoPlausible(m.video) ? m : undefined));
}

/**
 * Travail confié au cadre isolé (rendu, ou images fixes d'une scène libre, lot W7) : le cadre est ouvert, reçoit la
 * demande quand il est prêt, et retiré à la fin quoi qu'il arrive. `accepter` dit quelle réponse termine le travail
 * (avec le jeton de la demande : une fin forgée par une scène est ignorée).
 */
export function travailDansLeCadre<T>(message: VersRendu, transferts: ArrayBuffer[], secondesDeFilm: number, suivre: (m: Extract<DuRendu, { ms: "progres" }>) => void,
  accepter: (m: DuRendu) => T | undefined): Promise<T> {
  const origine = origineDuCadre(location);
  if (!origine || origine === location.origin) return Promise.reject(new Error("pas d'origine distincte pour le cadre de rendu : rendu refusé"));
  const cadre = document.createElement("iframe");
  // Autre origine que le studio (origineDuCadre) : ni OPFS, ni stockage, ni service worker du studio à portée ; sans
  // popups ni navigation du studio. allow-same-origin garde au cadre sa propre origine, pour sa garde de navigation.
  cadre.setAttribute("sandbox", "allow-scripts allow-same-origin");
  cadre.setAttribute("referrerpolicy", "no-referrer");
  cadre.title = "rendu isolé";
  // Visible pendant le rendu, réduit dans un coin : un cadre hors de l'écran, masqué ou recouvert n'est pas peint, et
  // la capture HTML-in-canvas échoue ou attend sans fin (« No cached paint record », vu le 8/12).
  Object.assign(cadre.style, { position: "fixed", right: "24px", bottom: "24px", width: "1280px", height: "720px", border: "0", pointerEvents: "none",
    zIndex: "1000", transform: "scale(0.25)", transformOrigin: "bottom right", boxShadow: "0 8px 32px rgba(0,0,0,.25)", background: "#fff" });
  cadre.src = `${origine}${CHEMIN_RENDU_ISOLE}?isole=1`;
  return new Promise((ok, echec) => {
    let pret = false, chargements = 0, fini = false, dernier = Date.now();
    const debut = Date.now(), global = delaiGlobalMs(secondesDeFilm);
    const fin = () => { fini = true; removeEventListener("message", ecouter); clearInterval(veille); cadre.remove(); };
    const arreter = (raison: string) => { if (!fini) { fin(); echec(new Error(raison)); } };
    const veille = setInterval(() => {
      if (!pret && Date.now() - debut > DELAI_PRET_MS) arreter("le cadre de rendu ne répond pas");
      else if (pret && Date.now() - dernier > DELAI_SANS_PROGRES_MS) arreter(`rendu sans progression depuis ${Math.round(DELAI_SANS_PROGRES_MS / 1000)} s : boucle infinie ou calcul trop long dans une scène ; cadre retiré`);
      else if (Date.now() - debut > global) arreter(`rendu plus long que ${Math.round(global / 60_000)} min ; cadre retiré`);
    }, 1000);
    // Un second chargement : le cadre a quitté sa page (navigation qui a échappé à la garde du cadre).
    cadre.addEventListener("load", () => { chargements += 1; if (chargements > 1) arreter("le cadre de rendu a quitté sa page (navigation) ; rendu arrêté, cadre détruit"); });
    const ecouter = (e: MessageEvent) => {
      if (e.source !== cadre.contentWindow || e.origin !== origine) return;
      const m = lireDuRendu(e.data);
      if (!m) return;
      if (m.ms === "pret" && !pret) {
        pret = true;
        dernier = Date.now();
        cadre.contentWindow!.postMessage(message, origine, transferts);
      } else if (m.ms === "progres") { dernier = Date.now(); suivre(m); }
      else if (m.ms === "erreur") arreter(m.erreur);
      // Fin forgée par une scène (sans le jeton) ou vidéo qui n'est pas un MP4 : ignorée, le vrai travail continue.
      else { const r = accepter(m); if (r !== undefined) { fin(); ok(r); } }
    };
    addEventListener("message", ecouter);
    document.body.append(cadre);
  });
}

/**
 * Contrôle de mise en page d'un film (finitions web) dans le cadre isolé : storyboard et code des scènes libres en
 * données, médias lus dans OPFS ; la sonde mesure chaque image de contrôle. Rend les défauts par scène, ou null si le
 * contrôle n'a pas pu se faire (scène en erreur, cadre muet : raison au journal de l'appelant par l'exception).
 */
export async function controleDansLeCadre(nom: string, film: Film, filigrane?: boolean): Promise<LintScene[]> {
  const s = stockageOpfs();
  const prepare = preparerFilm(film).film;
  const textes: Record<string, string> = { "storyboard.json": JSON.stringify(film) };
  for (const sc of prepare.scenes) {
    if (sc.type === "libre" && sc.fichier && sc.code === undefined) { const t = await lireTexte(s, nom, sc.fichier); if (t !== null) textes[sc.fichier] = t; }
    if (sc.type === "video") { const c = sc.fichier.replace(/\.mp4$/, ".clics.json"); const t = await lireTexte(s, nom, c); if (t !== null) textes[c] = t; }
  }
  const fichiers: Record<string, ArrayBuffer> = {};
  for (const c of fichiersDuFilm(prepare)) {
    const b = await s.lire(nom, c);
    if (!b) throw new Error(`fichier introuvable : « ${c} »`);
    fichiers[c] = await b.arrayBuffer();
  }
  // Filigrane (jamais posé dans le projet libre) : la sonde vérifierait qu'aucun texte ne passe sous le filigrane que le rendu posera.
  const avecFiligrane = filigrane ?? (await decisionForfait()).filigrane;
  const jeton = tirerJeton();
  const r = await travailDansLeCadre({ ms: "controle", demande: { jeton, textes, fichiers, filigrane: avecFiligrane } }, Object.values(fichiers), dureeFilmImages(prepare) / FPS, () => {},
    (m) => (m.ms === "controle" && m.jeton === jeton ? m : undefined));
  if (r.erreurs.length) throw new Error(r.erreurs.join(" ; "));
  if (r.ignorees) console.warn(`contrôle de mise en page : ${r.ignorees} ligne(s) non signée(s) ignorée(s) (une scène écrit dans la console comme la sonde)`);
  return rassemblerMesures(r.mesures, controlesParScene(prepare));
}

/** Bouton « Contrôler » du studio web : contrôle du storyboard enregistré, lint.json écrit ; fin annoncée par `ms-claude`. */
export async function controleProjetWeb(nom: string): Promise<void> {
  const s = stockageOpfs();
  const brut = await lireTexte(s, nom, "storyboard.json");
  if (brut === null) throw new Error("pas encore de storyboard à contrôler");
  let demarre!: () => void;
  const pret = new Promise<void>((ok) => { demarre = ok; });
  const travail = avecTravail(s, nom, "contrôle", async (journal) => {
    demarre();
    journal("contrôle de mise en page…");
    const lint = await controleDansLeCadre(nom, JSON.parse(brut) as Film);
    await ecrireLintProjet(s, nom, lint);
    const n = messagesLint(lint).length;
    journal(n ? `contrôle de mise en page : ${n} défaut${n > 1 ? "s" : ""}` : "contrôle de mise en page : aucun défaut");
  });
  await Promise.race([pret, travail]);
  const annoncer = (ok: boolean, texte: string) => dispatchEvent(new CustomEvent("ms-claude", { detail: { nom, type: "contrôle", ok, texte } }));
  travail.then(() => annoncer(true, ""), (e) => annoncer(false, String((e as Error)?.message ?? e))).finally(() => programmerSauvegarde(nom, 0));
}

export async function rendreDansLeNavigateur(nom: string, qualite: string, o: { captureHtml?: boolean; musique?: string } = {}) {
  const s = stockageOpfs();
  const debut = performance.now();
  signaler({ nom, etape: "préparation", progression: 0 });
  try {
    // Comme le rendu du Mac : les voix et les mots des sous-titres qui manquent sont faits d'abord (lot W6).
    const brut = await lireTexte(s, nom, "storyboard.json");
    const aRendre = brut ? preparerFilm(JSON.parse(brut)).film : null;
    const aFaire = aRendre ? await voixAFaireProjet(s, nom, aRendre, lexique) : null;
    if (aRendre && aFaire && (aFaire.aSynthetiser || aFaire.motsManquants)) {
      // Voix payantes à faire avant le rendu (toutes celles dont le fichier attendu manque) : le coût est annoncé et
      // accepté d'abord (retour du checker).
      const credits = aFaire.credits;
      if (credits && !confirm(tx().couts.voixAvantRendu(credits))) {
        throw new Error("Rendu annulé : les voix manquantes n’ont pas été synthétisées.");
      }
      signaler({ nom, etape: "voix off", progression: 0 });
      await genererVoixWeb(nom, undefined, { confirme: true });
    }
    // Musique originale (lot 0.5), comme `ms rendre --musique generee` : après les voix, par le service, coût annoncé.
    if (o.musique === "generee") {
      const { creditsMusiqueWeb, poserMusiqueWeb } = await import("./medias-web");
      const { credits } = await creditsMusiqueWeb(nom);
      if (credits && !confirm(tx().couts.musique(credits))) {
        throw new Error("Rendu annulé : la musique originale n’a pas été générée.");
      }
      signaler({ nom, etape: "musique originale", progression: 0 });
      await poserMusiqueWeb(nom);
    }
    const { d, film, forfait } = await demande(nom, qualite, o.captureHtml === true);
    await ecrireSousTitresWeb(s, nom, film);
    const r = await rendreDansLeCadre(d, dureeFilmImages(film) / FPS, (m) => signaler({ nom, etape: m.etape, progression: m.progression }));
    // Forfait gratuit (quatrième retour du checker) : la page du STUDIO pose le filigrane sur chaque image du MP4 reçu
    // (réencodage mediabunny), puis contrôle le film final. Le cadre des scènes n'y prend aucune part. Écart : rien
    // n'est enregistré.
    let video = r.video;
    if (forfait.filigrane) {
      signaler({ nom, etape: "filigrane", progression: 1 });
      const pose = await incrusterFiligraneWeb(r.video, film, dimensionsRendues(film.format, d.qualite)).catch((e) => { throw new Error(`filigrane impossible : ${String((e as Error)?.message ?? e)}`); });
      const defaut = await controlerFiligraneWeb(pose.video, pose.pastille).catch((e) => `contrôle du filigrane impossible : ${String((e as Error)?.message ?? e)}`);
      if (defaut) throw new Error(defaut);
      video = pose.video;
    }
    // Contrôle de mise en page fait pendant le rendu : avertissement seulement (décision 3), lint.json à jour.
    const lint = rassemblerMesures(r.lint, controlesParScene(film));
    await ecrireLintProjet(s, nom, lint).catch(() => {});
    const miseEnPage = messagesLint(lint);
    const secondesDeCalcul = ((performance.now() - debut) / 1000).toFixed(1);
    const n = await enregistrerRendu(s, nom, film, new Blob([video], { type: "video/mp4" }), {
      moteur: "web", captureHtml: o.captureHtml === true, navigateur: navigator.userAgent, qualite: d.qualite, secondesDeCalcul, forfait, images: dureeFilmImages(film),
      son: r.son ? { integre: Math.round(r.son.apres * 10) / 10, crete: null } : null, credit: film.musique?.credit ?? null, problemes: [], miseEnPage,
    }, creditsFilm({ musique: film.musique, voixOff: film.voixOff, langue: (await lireJson<{ langue?: string }>(s, nom, "projet.json"))?.langue ?? (await lireJson<{ langue?: string }>(s, nom, "etude.json"))?.langue }));
    programmerSauvegarde(nom, 0);
    return { version: n, secondes: Number(secondesDeCalcul) };
  } finally {
    signaler(null);
  }
}
