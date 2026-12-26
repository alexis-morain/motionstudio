import type { Film } from "../../src/film/schema";
import type { Directions } from "../../src/storyboard/directions-pur";
import type { Variantes } from "../../src/storyboard/variantes-pur";
import type { DemandePassee } from "../../src/storyboard/fil-demandes";
import type { EtatPlafond } from "../../src/claude/plafond";
import { estWeb } from "./web";
import { ecrirePreferencesWeb, entetesPlafonds, preferencesWeb } from "./preferences";
import type { Preferences } from "../../src/preferences-commun";
import { langue } from "./i18n";

export type Resume = {
  nom: string; titre: string; url: string; format: string; etat: "vide" | "etude" | "storyboard" | "film";
  travail: { type: string; debut: string } | null; miniature: string | null; modifie: number;
};

export type Projet = { url?: string; sansSite?: boolean; marque?: string; langue?: string; titre?: string | null; brief?: string; modele?: string; format?: string; maquettes?: string; voixOff?: Film["voixOff"] };

export type Detail = Resume & {
  etude: null | {
    url: string; titre: string; langue: string; palette: { fond: string; texte: string; accent: string };
    police?: string; policeSource?: string; logo: string | null; captures: { desktop: string; mobile: string } | null;
    images: { image: string; alt: string }[]; sections: { titre: string; image: string }[]; citations: { texte: string; auteur: string }[];
  };
  projet: Projet;
  /** Dernier travail fini et son issue (studio local) ; absent du studio web, qui annonce ses fins lui-même. */
  dernierTravail?: { type: string; ok: boolean; fin: string } | null;
  storyboard: Film | null;
  codes: Record<string, string>;
  historique: number;
  pack?: { date: string; gif: string; images: string[]; post: string | null; raisonPost?: string; perime: boolean } | null; // lot C1
  scenesSeules?: { fichier: string; octets: number; date: string }[];
  directions?: Directions | null; // styles à comparer (lot B2)
  variantes?: Variantes | null; // réécritures de l'accroche à comparer (lot B5)
  demandes?: DemandePassee[]; // la plus récente d'abord (lot B4)
  generes: Record<string, { type: "image" | "plan"; fichiers: string[]; prompt: string; date: string }>;
  coutImages: number;
  coutTotal: Record<string, number>;
  plafondImages: number | null; // euros par film ; null : sans plafond
  plafondModele: EtatPlafond;
  /** Les quatre formats rendus d'un coup (studio local). */
  exports?: { format: string; fichier: string; octets: number }[];
  exportsPerimes?: boolean; // le film a été rendu de nouveau depuis
  versions: { n: number; date: string; format?: string; qualite?: string; secondesDeCalcul?: string; images?: number }[];
  dateStoryboard: number;
  reference: null | { video: string; fiche: string };
  storyboardMd: string;
  rendu: null | { format?: string; qualite?: string; secondesDeCalcul?: string; images: number; son: { integre: number; crete: number } | null; credit: string | null; problemes: string[] };
  lint: null | Lint;
  videos: string[];
  journal: string[];
  sousTitres?: string[]; // film.srt, film.vtt quand ils existent
};

// Contrôle de mise en page (lint.json) : à jour tant que le storyboard enregistré n'a pas changé.
export type Lint = { date: string; format: string; aJour: boolean; messages: string[]; avis?: string[]; scenes: { scene: number; defauts: unknown[]; erreur?: string }[] };

export type Musique = { titre: string; fichier: string; credit: string; caractere: string };
export type Modele = { nom: string; description: string; duree: [number, number]; format: string; voix: boolean; consigne: string; perso?: true; maquettes?: "plat" | "3d"; scenes?: number };
export type MarqueResume = { slug: string; nom: string; accent: string; fond: string; ton: string; faits: number };
export type EntreeBiblio = { slug: string; resume: string; valide: boolean; duree: [number, number]; formats: string[]; emplacements: { chemin: string; type: string; max?: number }[]; origine?: string };
export type MarqueComplete = { nom: string; charte: { fond: string; texte: string; accent: string; palette?: string[] }; logo?: string | null; ton?: string; faits: { texte: string; source: string; date: string }[]; voix?: { moteur: string; voix: string } | null };
export type Media = { film: string; type: string; chemin: string; date: number };
// coutInconnu : un prix manque pour un modèle utilisé ; le total est alors un minimum.
export type Couts = { films: { film: string; total: Record<string, number>; claude?: Record<string, number>; coutInconnu?: boolean }[]; mois: { mois: string; total: Record<string, number>; coutInconnu?: boolean }[] };
export type Reglages = { version: string; outils: Record<string, boolean>; elevenlabs: boolean; service: boolean; claude: { pret: boolean; branche: string; fournisseur?: string; modeles?: { standard?: string; fort?: string }; avertissementLibre?: "local" | "inconnu" }; preferences?: Preferences; prononciations?: [string, string][]; plafonds: Record<string, { max: number; devise: string }>; mcp: string; dossiers: Record<string, string> };
export type Voix = { mac: { nom: string; langue: string }[]; elevenlabs: { id: string; nom: string }[]; gratuite?: boolean; service?: boolean; defaut?: { moteur: string; voix: string } };

// Jeton de l'API, posé par le serveur dans la page à chaque lancement (lot 0.4) : exigé sur /api.
export const jetonApi = () => document.querySelector<HTMLMetaElement>('meta[name="ms-jeton"]')?.content ?? "";
// Langue de l'interface (lot 1.4) : le moteur la reçoit pour écrire dans cette langue ce que Claude adresse à l'utilisateur.
export const avecJeton = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...(init.headers as Record<string, string> | undefined), "x-ms-jeton": jetonApi(), "x-ms-langue": langue(), ...entetesPlafonds() } });

async function appel<T>(chemin: string, init?: RequestInit): Promise<T> {
  const r = await fetch(chemin, avecJeton(init));
  const corps = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corps.erreur ?? `erreur ${r.status}`);
  return corps as T;
}
const json = (methode: string, corps: unknown): RequestInit => ({ method: methode, headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });
const formulaire = (f: File, extra: Record<string, string> = {}) => {
  const d = new FormData();
  d.append("fichier", f);
  for (const [k, v] of Object.entries(extra)) d.append(k, v);
  return { method: "POST", body: d };
};

export const api = {
  films: () => appel<Resume[]>("/api/films"),
  film: (nom: string) => appel<Detail>(`/api/films/${nom}`),
  // Studio web, film depuis un site (lot W5) : projet créé par le service worker, puis étude (service, Browser Run) et
  // storyboard menés par la page ; on rend la main quand le travail est lancé (le studio suit le journal).
  creer: async (corps: Record<string, unknown>) => {
    if (!estWeb() || typeof corps.url !== "string" || !corps.url || corps.sansSite || corps.marque) return appel<{ nom: string }>("/api/films", json("POST", corps));
    const m = await import("./claude-web");
    await m.verifierAvantEtude();
    const r = await appel<{ nom: string }>("/api/films", json("POST", corps));
    await m.etudeWeb(r.nom, corps.url, String(corps.brief ?? ""));
    return r;
  },
  enregistrer: (nom: string, film: Film, date?: number) => appel<{ film: Film; ajustements: string[] }>(`/api/films/${nom}/storyboard`,
    { ...json("PUT", film), headers: { "content-type": "application/json", ...(date ? { "x-date-storyboard": String(date) } : {}) } }),
  revenir: (nom: string, n: number) => appel<{ message: string }>(`/api/films/${nom}/versions/${n}/revenir`, json("POST", {})),
  // Studio web (lot W7) : Claude appelé depuis la page (crédits par le service, ou clé du client), travail suivi par le journal.
  regenerer: (nom: string, brief: string) => (estWeb() ? import("./claude-web").then((m) => m.storyboardWeb(nom, brief))
    : appel(`/api/films/${nom}/storyboard/regenerer`, json("POST", { brief }))),
  // Studio web (lot W3) : le rendu se fait dans la page, sans serveur ; le studio local garde son rendu serveur.
  // `qualiteMaximale` : capture HTML-in-canvas (décision d'Alexis du 8/12), sur demande seulement.
  rendre: (nom: string, musique: string, format: string, qualite = "1080p", qualiteMaximale = false) => estWeb()
    ? import("./rendu-web").then((m) => m.rendreDansLeNavigateur(nom, qualite, { captureHtml: qualiteMaximale, musique }))
    : appel(`/api/films/${nom}/rendu`, json("POST", { musique: musique || undefined, format, qualite, ...(qualiteMaximale ? { qualiteMaximale: true } : {}) })),
  rendreTousFormats: (nom: string, musique: string, qualite = "1080p") => appel(`/api/films/${nom}/rendu`, json("POST", { tousFormats: true, musique: musique || undefined, qualite })),
  // Export et import d'un projet en zip (studio web et studio local, même couche de stockage).
  // Studio web : un lien <a download> ne passe pas par le service worker (le serveur de fichiers répond à sa place,
  // vu le 8/12 dans Chrome), d'où la lecture par fetch puis un lien blob:.
  telecharger: async (url: string, nom: string) => {
    const r = await fetch(url, avecJeton());
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur ?? `erreur ${r.status}`);
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(await r.blob());
    lien.download = nom;
    document.body.append(lien);
    lien.click();
    setTimeout(() => { URL.revokeObjectURL(lien.href); lien.remove(); }, 10_000);
  },
  exporter: (nom: string) => api.telecharger(`/api/films/${nom}/exporter`, `${nom}.zip`),
  importer: (f: File) => appel<{ nom: string }>(`/api/films/importer?nom=${encodeURIComponent(f.name)}`, { method: "POST", body: f }),
  // Studio web (lot W6) : voix et sous-titres faits dans la page (service pour ElevenLabs, whisper dans le navigateur).
  // Studio local, voix gratuite (lot 0.6) : Piper dans la fenêtre, fichiers déposés au moteur, puis son travail « voix ».
  voix: (nom: string, voixOff: Film["voixOff"]) => estWeb()
    ? import("./voix-web").then((m) => m.genererVoixWeb(nom, voixOff))
    : voixOff?.moteur === "gratuite" ? import("./voix-locale").then((m) => m.voixGratuiteLocale(nom, voixOff))
    : appel(`/api/films/${nom}/voix`, json("POST", { voixOff })),
  visite: (nom: string, secondes: number) => (estWeb() ? import("./claude-web").then((m) => m.visiteWeb(nom, secondes))
    : appel(`/api/films/${nom}/visite`, json("POST", { secondes }))),
  ecran: (nom: string, secondes: number) => appel(`/api/films/${nom}/ecran`, json("POST", { secondes })),
  // Studio web (lot W6) : la vidéo est convertie dans la page (MP4, images clés serrées) avant d'être rangée.
  importerVideo: async (nom: string, f: File) => {
    if (!estWeb()) return appel<{ video: string }>(`/api/films/${nom}/videos`, formulaire(f));
    const { convertirPourScene } = await import("../../src/web/convertir-video");
    return api.envoyerVideo(nom, (await convertirPourScene(f)).mp4, f.name.replace(/\.[^.]+$/, ".mp4"), null);
  },
  envoyerVideo: (nom: string, mp4: Blob, nomFichier: string, clics: { largeur: number; hauteur: number; clics: { t: number; x: number; y: number }[] } | null) => {
    const d = new FormData();
    d.append("fichier", new File([mp4], nomFichier, { type: "video/mp4" }));
    if (clics) d.append("clics", JSON.stringify(clics));
    return appel<{ video: string; clics: number }>(`/api/films/${nom}/videos`, { method: "POST", body: d });
  },
  envoyerFichier: (nom: string, f: File, type: "image" | "logo") => appel<{ chemin: string }>(`/api/films/${nom}/fichiers`, formulaire(f, { type })),
  ecrireLibre: (nom: string, position: number, intention: string, inserer = false) => (estWeb() && !inserer
    ? import("./claude-web").then((m) => m.libreWeb(nom, position, intention))
    : appel(`/api/films/${nom}/scenes/${position}/libre`, json("POST", { intention, inserer }))),
  garderBibliotheque: (nom: string, position: number) => appel(`/api/films/${nom}/scenes/${position}/bibliotheque`, json("POST", {})),
  preparerPack: (nom: string) => appel(`/api/films/${nom}/pack`, json("POST", {})),
  telechargerPack: (nom: string) => api.telecharger(`/api/films/${nom}/pack`, `${nom}-pack.zip`),
  exporterScene: (nom: string, position: number, webm: boolean) => appel(`/api/films/${nom}/scenes/${position}/exporter`, json("POST", { webm })),
  diriger: (nom: string) => appel(`/api/films/${nom}/directions`, json("POST", {})),
  varier: (nom: string, position: number) => appel(`/api/films/${nom}/scenes/${position}/variantes`, json("POST", {})),
  demander: (nom: string, position: number, texte: string) => (estWeb() ? import("./claude-web").then((m) => m.demandeWeb(nom, position, texte))
    : appel(`/api/films/${nom}/scenes/${position}/demande`, json("POST", { texte }))),
  // Plafond de dépense du modèle pour ce film, en dollars ; null : celui par défaut.
  reglerPlafond: (nom: string, plafond: number | null) => appel(`/api/films/${nom}/plafond`, json("PUT", { plafond })),
  annuler: (nom: string) => appel<{ message: string }>(`/api/films/${nom}/annuler`, json("POST", {})),
  doubler: (nom: string, langue: string) => (estWeb() ? import("./claude-web").then((m) => m.doublerWeb(nom, langue))
    : appel<{ nom: string }>(`/api/films/${nom}/doubler`, json("POST", { langue }))),
  // Studio web (lot 0.5) : images et plans générés dans la page, par le service (crédits).
  generer: (nom: string, position: number, type: "image" | "plan", intention = "") => (estWeb()
    ? import("./medias-web").then((m) => m.genererWeb(nom, position, type, intention))
    : appel(`/api/films/${nom}/scenes/${position}/generer`, json("POST", { type, intention }))),
  choisir: (nom: string, position: number, chemin: string) => appel(`/api/films/${nom}/scenes/${position}/choisir`, json("POST", { chemin })),
  // Studio web (lot W8) : lien téléchargé par le service (yt-dlp dans un conteneur) ou fichier importé, puis coupes et fiche par la page.
  reference: (nom: string, source: string | File) => (estWeb() ? import("./claude-web").then((m) => m.referenceWeb(nom, source))
    : appel(`/api/films/${nom}/reference`, json("POST", { source: String(source) }))),
  facecam: (nom: string, f: File) => (estWeb() ? import("./facecam-web").then((m) => m.poserFacecamWeb(nom, f)) : appel(`/api/films/${nom}/facecam`, formulaire(f))),
  // Studio web (finitions) : contrôle de mise en page dans le cadre de rendu isolé, mené par la page.
  controler: (nom: string) => (estWeb() ? import("./rendu-web").then((m) => m.controleProjetWeb(nom)) : appel(`/api/films/${nom}/lint`, json("POST", {}))),
  dupliquer: (nom: string) => appel<{ nom: string }>(`/api/films/${nom}/dupliquer`, json("POST", {})),
  supprimer: (nom: string) => appel(`/api/films/${nom}`, { method: "DELETE" }),
  musiques: () => appel<Record<string, Musique>>("/api/musiques"),
  modeles: () => appel<Record<string, Modele>>("/api/modeles"),
  garderModele: (film: string, nom: string) => appel<{ cle: string }>(`/api/films/${film}/modele`, json("POST", { nom })),
  supprimerModele: (cle: string) => appel(`/api/modeles/${cle}`, { method: "DELETE" }),
  marques: () => appel<MarqueResume[]>("/api/marques"),
  marque: (slug: string) => appel<MarqueComplete>(`/api/marques/${slug}`),
  majMarque: (slug: string, corps: Partial<MarqueComplete>) => appel<MarqueComplete>(`/api/marques/${slug}`, json("PUT", corps)),
  etatMarque: (slug: string) => appel<{ enCours: boolean; ok: boolean | null }>(`/api/marques/${slug}/etat`),
  marqueDepuisSite: (url: string, slug: string) => appel(`/api/marques`, json("POST", { url, slug })),
  bibliotheque: () => appel<EntreeBiblio[]>("/api/bibliotheque"),
  validerEntree: (slug: string) => appel(`/api/bibliotheque/${slug}/valider`, json("POST", {})),
  supprimerEntree: (slug: string) => appel(`/api/bibliotheque/${slug}/supprimer`, json("POST", {})),
  medias: () => appel<{ fichiers: Media[]; musiques: Record<string, Musique>; bruitages: Record<string, { titre: string; nature: string; duree: number }> }>("/api/medias"),
  couts: () => appel<Couts>("/api/couts"),
  reglages: async () => {
    const r = await appel<Reglages>("/api/reglages");
    if (!estWeb()) return r;
    const [{ default: lexique }, { lireLexique }] = await Promise.all([import("../../src/voix/prononciation.txt?raw"), import("../../src/voix/prononciation-pure")]);
    return { ...r, preferences: preferencesWeb(), prononciations: lireLexique(lexique) };
  },
  // Préférences : seuls les champs donnés changent, null remet la valeur d'usine. Rend les préférences complètes.
  preferences: async (changements: Record<string, unknown>): Promise<Preferences> =>
    (estWeb() ? ecrirePreferencesWeb(changements) : appel<Preferences>("/api/reglages/preferences", json("PUT", changements))),
  listeVoix: () => (estWeb() ? import("./voix-web").then((m) => m.listeVoixWeb() as Promise<Voix>) : appel<Voix>("/api/voix")),
};
