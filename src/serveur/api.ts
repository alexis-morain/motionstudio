// API du studio local. Les travaux longs (étude, storyboard, rendu, enregistrements) passent par la CLI `ms`,
// lancée en arrière-plan par `lancer` (injecté, pour les tests). Un seul rendu à la fois : deux rendus simultanés
// peuvent bloquer l'assemblage (cache webpack partagé).
import { cpSync, existsSync, realpathSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { LANGUES_INTERFACE } from "../i18n/langue";
import { extname, join, resolve, sep } from "node:path";
import { PAGE_CADRE, politiqueCadre, CHEMIN_CADRE } from "../libre/protocole-cadre";
import { nomDepuisUrl } from "../lot";
import { lireMusiques } from "../musiques";
import { fichiersManquants, preparerFilm, sansCodes } from "../rendu/preparer";
import { storyboardMarkdown } from "../storyboard/generer";
import { annulerDerniere, demandeGlobale, lireFil } from "../storyboard/demande";
import { fichiersDuPack, lirePack } from "../rendu/pack";
import { ecrireZip } from "../stockage/zip";
import { lireDirections } from "../storyboard/directions";
import { lireVariantes } from "../storyboard/variantes";
import { peutVarier } from "../storyboard/variantes-pur";
import { formeDOnde } from "../rendu/forme";
import { etatPlafond, reglerPlafond } from "../claude/plafond";
import { ecrirePreferences } from "../preferences";
import { plafondDuPoste } from "../couts-commun";
import { lireCouts } from "../couts";
import { coutsDeCopie } from "../couts-commun";
import { listerVersions, revenirAVersion } from "../rendu/versions";
import { coutsDesFilms, mediasDesFilms, reglages as reglagesStudio } from "./listes";
import { avisLint, empreinteFilm, messagesLint } from "../rendu/lint";
import { importerVideo } from "../etude/enregistrer";
import { lireArticle } from "../etude/article";
import { etudeSansSite } from "../etude/etudier";
import { lireDuree, MODELES, type ChoixDuree } from "../modeles";
import { enregistrerModele, listerModelesPerso, poserModele, supprimerModele } from "../modeles-perso";
import { listerVoix, voixADire } from "../voix/voix";
import { voixParDefaut, VOIX_GRATUITE } from "../voix/gratuite";
import { MODELES_PIPER } from "../voix/piper-modeles";
import { assurerModele } from "../voix/modeles-locaux";
import { dureeWav } from "../son/wav";
import { lireFicheRendu } from "../rendu/fiche";
import { creerApiWeb } from "../stockage/api-web";
import { stockageDisque } from "../stockage/disque";
import { RACINE } from "../chemins";

// `env` : variables du travail lancé (MS_LANGUE_INTERFACE, langue de l'interface du studio qui l'a demandé, lot 1.4).
export type Lanceur = (args: string[], fin?: (code: number) => void, env?: Record<string, string>) => void;
// `jeton` : tiré à chaque lancement du studio (scripts/serveur.ts), posé dans la page du studio, exigé sur /api en
// en-tête `x-ms-jeton` (lot 0.4). Le cadre des scènes libres (origine opaque) et les autres sites ne le connaissent pas.
// `modelesVoix` : dossiers où chercher les modèles de la voix gratuite (servis sous /voix/, lot 0.6) ; `telechargerVers` et
// `sourceVoix` : où et d'où les télécharger (vérifiés) quand aucun dossier ne les a.
type Options = { racine: string; lancer: Lanceur; jeton: string; ui?: string; marques?: string; bibliotheque?: string; mesModeles?: string; modelesVoix?: string[]; telechargerVers?: string; sourceVoix?: string | null };
type Travail = { type: string; debut: string };

const NOM = /^[a-z0-9][a-z0-9-]{0,79}$/;
const TYPES: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".gif": "image/gif", ".webm": "video/webm", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".csv": "text/csv; charset=utf-8",
};

const FORMATS = ["16:9", "4:5", "1:1", "9:16"];
const slug = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const repondre = (corps: unknown, statut = 200) => Response.json(corps, { status: statut });
const erreur = (message: string, statut = 400) => repondre({ erreur: message }, statut);
const lireJson = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);

// Sert un fichier sous `base` seulement ; gère les requêtes Range (lecture et déplacement dans les vidéos).
function servirFichier(base: string, relatif: string, requete: Request): Response {
  const chemin = resolve(base, relatif);
  if (!chemin.startsWith(resolve(base) + sep)) return new Response("interdit", { status: 403 });
  if (!existsSync(chemin) || !statSync(chemin).isFile()) return new Response("introuvable", { status: 404 });
  if (!realpathSync(chemin).startsWith(realpathSync(base) + sep)) return new Response("interdit", { status: 403 });
  const fichier = Bun.file(chemin);
  const type = TYPES[extname(chemin).toLowerCase()] ?? "application/octet-stream";
  const taille = fichier.size;
  const plage = requete.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (plage) {
    const debut = plage[1] ? Number(plage[1]) : 0;
    const fin = plage[2] ? Math.min(Number(plage[2]), taille - 1) : taille - 1;
    return new Response(fichier.slice(debut, fin + 1), {
      status: 206,
      headers: { "content-type": type, "content-range": `bytes ${debut}-${fin}/${taille}`, "accept-ranges": "bytes", "content-length": String(fin - debut + 1) },
    });
  }
  return new Response(fichier, { headers: { "content-type": type, "accept-ranges": "bytes", "cache-control": "no-cache" } });
}

// Voix du Mac à effet (cloches, robots, chuchotements) : écartées de la liste.
const FANTAISIE = new Set(["Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Good News", "Jester", "Organ", "Superstar",
  "Trinoids", "Whisper", "Wobble", "Zarvox", "Grandma", "Grandpa", "Junior", "Kathy", "Ralph", "Fred"]);

const ELOQUENCE = new Set(["Eddy", "Flo", "Reed", "Rocko", "Sandy", "Shelley"]);

export function creerApi({ racine, lancer, jeton, ui, marques, bibliotheque, mesModeles, modelesVoix = [], telechargerVers, sourceVoix = null }: Options) {
  if (typeof jeton !== "string" || !/^[A-Za-z0-9_-]{16,}$/.test(jeton)) throw new Error("jeton de l'API absent, trop court ou mal formé (16 caractères au moins, lettres, chiffres, - et _)");
  const attendu = Buffer.from(jeton);
  const jetonValide = (j: string | null) => !!j && Buffer.byteLength(j) === attendu.length && timingSafeEqual(Buffer.from(j), attendu);
  let voixEnCache: Promise<{ mac: { nom: string; langue: string }[]; elevenlabs: { id: string; nom: string }[]; gratuite: boolean }> | null = null;
  const travaux = new Map<string, Travail>();
  // Dernier travail fini de chaque film, avec son issue : l'éditeur annonce « film prêt » ou l'échec (audit du 25/12).
  const finis = new Map<string, { type: string; ok: boolean; fin: string }>();
  const formes = new Map<string, number[]>();
  let renduEnCours: string | null = null;
  const dossier = (nom: string) => join(racine, nom);

  // Langue de l'interface de la requête en cours (en-tête x-ms-langue), suivie à travers ses await.
  const requeteCourante = new AsyncLocalStorage<{ langue?: string }>();

  function demarrer(nom: string, type: string, args: string[]) {
    travaux.set(nom, { type, debut: new Date().toISOString() });
    finis.delete(nom);
    // Rendu, contrôle et écriture d'une scène libre (aperçus) ouvrent un navigateur de rendu : un seul à la fois.
    if (["rendu", "contrôle", "scène libre", "modification", "variantes", "directions", "export", "pack", "doublage"].includes(type)) renduEnCours = nom;
    const langue = requeteCourante.getStore()?.langue;
    lancer(args, (code) => {
      travaux.delete(nom);
      finis.set(nom, { type, ok: !code, fin: new Date().toISOString() });
      if (renduEnCours === nom) renduEnCours = null;
    }, langue ? { MS_LANGUE_INTERFACE: langue } : undefined);
  }

  function resume(nom: string) {
    const d = dossier(nom);
    const etude = lireJson(join(d, "etude.json"));
    const storyboard = lireJson(join(d, "storyboard.json"));
    const film = existsSync(join(d, "film.mp4"));
    return {
      nom,
      titre: etude?.titre ?? nom,
      url: etude?.url ?? "",
      format: storyboard?.format ?? "16:9",
      etat: film ? "film" : storyboard ? "storyboard" : etude ? "etude" : "vide",
      travail: travaux.get(nom) ?? null,
      miniature: existsSync(join(d, "vignette.jpg")) ? `/media/${nom}/vignette.jpg?v=${Math.round(statSync(join(d, "vignette.jpg")).mtimeMs)}` : existsSync(join(d, "planche.png")) ? `/media/${nom}/planche.png` : existsSync(join(d, "captures/desktop.png")) ? `/media/${nom}/captures/desktop.png` : null,
      modifie: statSync(d).mtimeMs,
    };
  }

  // Dernier contrôle de mise en page (lint.json), dit « à jour » si le storyboard n'a pas changé depuis.
  function lint(nom: string) {
    const d = dossier(nom);
    const l = lireJson(join(d, "lint.json"));
    if (!l) return null;
    let aJour = false;
    try { aJour = l.empreinte === empreinteFilm(preparerFilm(lireJson(join(d, "storyboard.json"))).film); } catch { /* storyboard invalide */ }
    return { ...l, aJour, messages: messagesLint(l.scenes ?? []), avis: avisLint(l.scenes ?? []) };
  }

  // Code des scènes libres écrites, par fichier : l'aperçu du studio le compile dans la page.
  function codes(d: string, storyboard: { scenes?: { type?: string; fichier?: string }[] } | null): Record<string, string> {
    const r: Record<string, string> = {};
    for (const s of storyboard?.scenes ?? []) {
      if (s.type !== "libre" || typeof s.fichier !== "string" || !/^libres\/[a-z0-9-]+\.tsx$/.test(s.fichier)) continue;
      const f = join(d, s.fichier);
      if (existsSync(f)) r[s.fichier] = readFileSync(f, "utf8");
    }
    return r;
  }

  const lireTexte = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : null);
  function detail(nom: string) {
    const d = dossier(nom);
    const etude = lireJson(join(d, "etude.json"));
    const storyboard = lireJson(join(d, "storyboard.json"));
    const journal = existsSync(join(d, "travail.log")) ? readFileSync(join(d, "travail.log"), "utf8").trim().split("\n").slice(-6) : [];
    const exports = FORMATS.map((f) => ({ format: f, fichier: `exports/film-${f.replace(":", "x")}.mp4` })).filter((e) => existsSync(join(d, e.fichier)));
    return {
      ...resume(nom),
      etude: etude && { url: etude.url, titre: etude.titre, langue: etude.langue, palette: etude.palette, police: etude.police?.famille, policeSource: etude.policeSource,
        logo: etude.logo, captures: etude.captures ?? null, images: etude.images ?? [], sections: etude.sections ?? [], citations: etude.citations ?? [] },
      projet: lireJson(join(d, "projet.json")) ?? {},
      storyboard,
      codes: codes(d, storyboard),
      generes: lireJson(join(d, "generes.json")) ?? {},
      versions: listerVersions(d),
      // Les quatre formats rendus d'un coup (audit du 25/12), dans l'ordre des formats.
      exports: exports.map((e) => ({ ...e, octets: statSync(join(d, e.fichier)).size })),
      // Film rendu depuis (rendu simple, version reprise) : ces fichiers montrent le film d'avant.
      exportsPerimes: exports.length > 0 && existsSync(join(d, "film.mp4")) && statSync(join(d, "film.mp4")).mtimeMs > Math.max(...exports.map((e) => statSync(join(d, e.fichier)).mtimeMs)),
      reference: existsSync(join(d, "reference", "reference.mp4")) ? { video: "reference/reference.mp4", fiche: existsSync(join(d, "reference", "reference.md")) ? readFileSync(join(d, "reference", "reference.md"), "utf8") : "" } : null,
      dateStoryboard: existsSync(join(d, "storyboard.json")) ? statSync(join(d, "storyboard.json")).mtimeMs : 0,
      coutTotal: (lireJson(join(d, "couts.json"))?.postes ?? []).reduce((t: Record<string, number>, p: { cout: number; devise: string }) => ({ ...t, [p.devise]: Math.round(((t[p.devise] ?? 0) + p.cout) * 1000) / 1000 }), {}),
      coutImages: (lireJson(join(d, "couts.json"))?.postes ?? []).filter((p: { poste: string }) => p.poste === "images").reduce((t: number, p: { cout: number }) => t + p.cout, 0),
      plafondImages: plafondDuPoste("images")?.max ?? null,
      plafondModele: etatPlafond(lireTexte(join(d, "projet.json")), lireCouts(d), process.env.MS_PLAFOND_FILM),
      historique: existsSync(join(d, "historique")) ? readdirSync(join(d, "historique")).filter((f) => f.endsWith(".json")).length : 0,
      pack: lirePack(d),
      // Scènes sorties seules (lot C1), la plus récente d'abord.
      scenesSeules: (existsSync(join(d, "exports")) ? readdirSync(join(d, "exports")) : []).filter((x) => /^scene-\d+\.(mp4|webm)$/.test(x))
        .map((x) => { const s = statSync(join(d, "exports", x)); return { fichier: `exports/${x}`, octets: s.size, date: s.mtime.toISOString() }; })
        .sort((a, b) => b.date.localeCompare(a.date)),
      demandes: lireFil(d),
      variantes: lireVariantes(d),
      directions: lireDirections(d),
      storyboardMd: existsSync(join(d, "STORYBOARD.md")) ? readFileSync(join(d, "STORYBOARD.md"), "utf8") : "",
      rendu: lireFicheRendu(join(d, "rendu.json")),
      lint: lint(nom),
      videos: existsSync(join(d, "videos")) ? readdirSync(join(d, "videos")).filter((f) => f.endsWith(".mp4")).map((f) => `videos/${f}`) : [],
      journal,
      dernierTravail: finis.get(nom) ?? null,
    };
  }

  return async function api(requete: Request): Promise<Response> {
    const langue = requete.headers.get("x-ms-langue");
    return requeteCourante.run({ langue: (LANGUES_INTERFACE as readonly (string | null)[]).includes(langue) ? langue! : undefined }, () => traiter(requete));
  };

  async function traiter(requete: Request): Promise<Response> {
    const url = new URL(requete.url);
    // Studio local seulement : hôte local (contre le DNS rebinding), origine locale si le navigateur en envoie une.
    const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;
    const origine = requete.headers.get("origin");
    // Origine illisible (« ::garbage ») : refusée comme une origine étrangère, pas une erreur du serveur.
    const hoteOrigine = (o: string) => { try { return new URL(o).hostname; } catch { return ""; } };
    if (!LOCAL.test(url.hostname) || (origine && origine !== "null" && !LOCAL.test(hoteOrigine(origine)))) {
      return new Response("interdit : studio local uniquement", { status: 403 });
    }
    if (origine === "null") return new Response("interdit : origine inconnue", { status: 403 });
    const morceaux = url.pathname.split("/").filter(Boolean);
    const methode = requete.method;

    if (morceaux[0] === "media" && morceaux.length >= 3) {
      const nom = morceaux[1];
      if (!NOM.test(nom) || !existsSync(dossier(nom))) return new Response("introuvable", { status: 404 });
      return servirFichier(dossier(nom), decodeURIComponent(morceaux.slice(2).join("/")), requete);
    }

    // Modèles de la voix gratuite (lot 0.6) : fichiers du manifeste seulement, lus par la page (même origine, sans jeton).
    if (morceaux[0] === "voix" && morceaux.length === 2 && (methode === "GET" || methode === "HEAD")) {
      const nom = decodeURIComponent(morceaux[1]);
      const f = Object.values(MODELES_PIPER).flatMap((m) => m.fichiers).find((x) => x.nom === nom);
      if (!f) return new Response("introuvable", { status: 404 });
      for (const dir of modelesVoix) if (existsSync(join(dir, nom))) return servirFichier(dir, nom, requete);
      if (!telechargerVers) return new Response("modèle de voix absent", { status: 404 });
      try { await assurerModele(telechargerVers, f, sourceVoix); } catch (e) { return new Response((e as Error).message, { status: 502 }); }
      return servirFichier(telechargerVers, nom, requete);
    }

    if (morceaux[0] === "api") {
      if (!jetonValide(requete.headers.get("x-ms-jeton"))) return erreur("jeton du studio absent ou faux", 401);
      // Écritures JSON : le type de contenu est exigé, ce qui interdit les envois « simples » d'un formulaire web.
      const multipart = /\/(videos|fichiers|facecam)$|^\/api\/films\/importer$|\/voix\/[^/]+$/.test(url.pathname);
      const corpsAttendu = (methode === "POST" || methode === "PUT") && !multipart;
      if (corpsAttendu && requete.headers.get("content-length") !== "0" && !(requete.headers.get("content-type") ?? "").includes("application/json")) {
        return erreur("contenu JSON attendu (content-type: application/json)", 415);
      }
      try {
        if (morceaux[1] === "musiques" && methode === "GET") return repondre(lireMusiques());
        if (morceaux[1] === "modeles" && methode === "GET") return repondre({ ...MODELES, ...listerModelesPerso(mesModeles) });
        if (morceaux[1] === "modeles" && morceaux.length === 3 && methode === "DELETE") {
          try { supprimerModele(morceaux[2], mesModeles); return repondre({ ok: true }); } catch (e) { return erreur((e as Error).message); }
        }
        // Coque (lot 5.8) : bibliothèque, fiche de marque, médias, coûts, réglages.
        if (morceaux[1] === "bibliotheque") {
          const b = await import("../bibliotheque/bibliotheque");
          const rac = bibliotheque ?? b.RACINE_BIBLIOTHEQUE;
          if (morceaux.length === 2 && methode === "GET") {
            return repondre(b.listerBibliotheque(rac, { toutes: true }).map((e) => ({ slug: e.slug, ...e.meta })));
          }
          const slug = morceaux[2] ?? "";
          if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug) || !existsSync(join(rac, slug))) return erreur("entrée de bibliothèque inconnue", 404);
          if (morceaux[3] === "valider" && methode === "POST") { b.validerEntree(slug, rac); return repondre({ ok: true }); }
          if (morceaux[3] === "supprimer" && methode === "POST") {
            mkdirSync(join(rac, ".corbeille"), { recursive: true });
            renameSync(join(rac, slug), join(rac, ".corbeille", `${slug}-${Date.now()}`));
            return repondre({ ok: true });
          }
        }
        if (morceaux[1] === "medias" && methode === "GET") {
          const { lireMusiques } = await import("../musiques");
          const { lireBruitages } = await import("../bruitages");
          let bruitages = {};
          try { bruitages = lireBruitages(); } catch { /* banque absente */ }
          return repondre({ fichiers: mediasDesFilms(racine), musiques: lireMusiques(), bruitages });
        }
        if (morceaux[1] === "couts" && methode === "GET") return repondre(coutsDesFilms(racine));
        if (morceaux[1] === "reglages" && morceaux.length === 2 && methode === "GET") return repondre(await reglagesStudio(RACINE));
        // Préférences (voix, prononciations, plafonds, moteur de rendu, langue) : écrites ici, relues par le moteur à chaque
        // usage, donc sans redémarrage. Aucune clé ni aucun dossier ne passe par là : fenêtre de réglages de l'app.
        if (morceaux[1] === "reglages" && morceaux[2] === "preferences" && morceaux.length === 3 && methode === "PUT") {
          try { return repondre(ecrirePreferences(await requete.json())); } catch (e) { return erreur((e as Error).message); }
        }
        if (morceaux[1] === "marques" && morceaux[2] && morceaux.length === 3) {
          const m = await import("../marques/marque");
          try {
            if (methode === "GET") return repondre(m.lireMarque(morceaux[2], marques));
            if (methode === "PUT") {
              const avant = m.lireMarque(morceaux[2], marques);
              const corps = await requete.json();
              return repondre(m.ecrireMarque(morceaux[2], { ...avant, ...(corps.nom ? { nom: String(corps.nom) } : {}), ...(corps.ton !== undefined ? { ton: String(corps.ton) } : {}),
                ...(Array.isArray(corps.faits) ? { faits: corps.faits } : {}) }, marques));
            }
          } catch (e) { return erreur((e as Error).message); }
        }
        // Étude d'une nouvelle marque : la page suit son état, pour montrer la marque ou dire que l'étude a échoué.
        if (morceaux[1] === "marques" && morceaux[2] && morceaux[3] === "etat" && methode === "GET") {
          const cle = `marque-${morceaux[2]}`;
          return repondre({ enCours: travaux.has(cle), ok: finis.get(cle)?.ok ?? null });
        }
        if (morceaux[1] === "marques" && morceaux.length === 2 && methode === "POST") {
          const { url = "", slug: s = "" } = await requete.json().catch(() => ({}));
          if (!/^https?:\/\/\S+$/.test(String(url))) return erreur("URL attendue (http ou https)");
          if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(String(s))) return erreur("nom de marque : minuscules, chiffres et tirets");
          if (travaux.has(`marque-${s}`)) return erreur("cette marque est déjà en préparation", 409);
          const { listerMarques } = await import("../marques/marque");
          if (listerMarques(marques).some((x) => x.slug === s)) return erreur("une marque porte déjà ce nom : choisis-en un autre", 409);
          demarrer(`marque-${s}`, "nouvelle marque", ["marque", "site", String(url), String(s)]);
          return repondre({ slug: s }, 202);
        }
        if (morceaux[1] === "marques" && methode === "GET") {
          const { listerMarques } = await import("../marques/marque");
          return repondre(listerMarques(marques).map(({ slug, marque: m }) => ({ slug, nom: m.nom, accent: m.charte.accent, fond: m.charte.fond, ton: m.ton ?? "", faits: m.faits.length })));
        }
        if (morceaux[1] === "voix" && methode === "GET") {
          voixEnCache ??= listerVoix().then((v) => ({
            // Français de France en entier ; anglais sans les voix de synthèse ancienne (Eddy, Flo…) déjà proposées en français.
            // Langues du doublage (lot 3.3) : français, anglais, espagnol, allemand, italien.
            mac: v.mac.filter((x) => !FANTAISIE.has(x.nom) && (x.langue === "fr_FR" || (/^(en_(US|GB)|es_ES|de_DE|it_IT)$/.test(x.langue) && !ELOQUENCE.has(x.nom))))
              .sort((a, b) => (a.nom === "Thomas" ? -1 : b.nom === "Thomas" ? 1 : 0)),
            elevenlabs: v.elevenlabs,
            // Voix gratuite (Piper, dans la fenêtre) et voix par défaut de la plateforme (Windows : la gratuite, lot 0.6).
            gratuite: VOIX_GRATUITE !== null,
          }));
          return repondre({ ...(await voixEnCache), defaut: voixParDefaut() });
        }

        if (morceaux[1] === "films" && morceaux.length === 2) {
          if (methode === "GET") {
            mkdirSync(racine, { recursive: true });
            // Un film = un dossier avec une étude, un storyboard ou un travail ; les autres dossiers (aperçus, lots) sont ignorés.
            const noms = readdirSync(racine).filter((n) => NOM.test(n) && statSync(dossier(n)).isDirectory()
              && (travaux.has(n) || ["etude.json", "storyboard.json", "travail.log"].some((f) => existsSync(join(dossier(n), f)))));
            return repondre(noms.map(resume).sort((a, b) => b.modifie - a.modifie));
          }
          if (methode === "POST") {
            const corps = await requete.json();
            const marque = typeof corps.marque === "string" && corps.marque ? corps.marque : null;
            const sansSite = corps.sansSite === true || !!marque;
            if (!sansSite && (typeof corps.url !== "string" || !/^https?:\/\/[^\s]+$/.test(corps.url))) return erreur("URL attendue (http ou https)");
            if (corps.format && !FORMATS.includes(corps.format)) return erreur("format : 16:9, 4:5, 1:1 ou 9:16");
            if (corps.maquettes && !["plat", "3d"].includes(corps.maquettes)) return erreur("maquettes : plat ou 3d");
            let briefGuide;
            try { briefGuide = (await import("../storyboard/brief")).lireBriefGuide(corps.briefGuide); } catch (e) { return erreur((e as Error).message); }
            let article;
            try { article = sansSite && !marque ? lireArticle(corps.article) : null; } catch (e) { return erreur((e as Error).message); }
            let duree: ChoixDuree;
            try { duree = lireDuree(corps.duree); } catch (e) { return erreur((e as Error).message); }
            let choix: Record<string, any>;
            try { choix = poserModele({ format: corps.format, maquettes: corps.maquettes, duree }, String(corps.modele || "lancement"), mesModeles); } catch (e) { return erreur((e as Error).message); }
            let nom: string;
            try { nom = corps.nom ? String(corps.nom) : sansSite ? slug(String(corps.titre ?? corps.marque ?? corps.brief ?? "projet")) || "projet" : nomDepuisUrl(corps.url); } catch { return erreur("URL illisible"); }
            if (!NOM.test(nom)) return erreur("nom de film : minuscules, chiffres et tirets");
            if (travaux.has(nom)) return erreur("ce film est déjà en préparation", 409);
            if (existsSync(dossier(nom)) && existsSync(join(dossier(nom), "etude.json"))) return erreur(`un film « ${nom} » existe déjà`, 409);
            mkdirSync(dossier(nom), { recursive: true });
            const projet = {
              url: sansSite ? "" : corps.url, sansSite, titre: corps.titre ?? null, brief: corps.brief ?? "",
              langue: ["fr", "en", "es", "de", "it"].includes(corps.langue) ? corps.langue : undefined,
              ...(Object.keys(briefGuide).length ? { briefGuide } : {}),
              ...choix, format: choix.format ?? MODELES[choix.modele].format, maquettes: choix.maquettes ?? "plat", voixOff: corps.voixOff ?? null,
            };
            if (marque) {
              // Film depuis un kit de marque (lot 5.1) : charte, logo, polices et faits sans refaire d'étude.
              const m = await import("../marques/marque");
              let k;
              try { k = m.lireMarque(marque, marques); } catch (e) { rmSync(dossier(nom), { recursive: true, force: true }); return erreur((e as Error).message); }
              m.etudeDepuisMarque(marque, dossier(nom), marques, { titre: String(corps.titre ?? k.nom), brief: String(corps.brief ?? "") });
              writeFileSync(join(dossier(nom), "projet.json"), JSON.stringify({ ...projet, sansSite: false, marque, voixOff: corps.voixOff ?? k.voix ?? null }, null, 2));
              return repondre({ nom }, 201);
            }
            writeFileSync(join(dossier(nom), "projet.json"), JSON.stringify(projet, null, 2));
            if (sansSite) {
              etudeSansSite(dossier(nom), String(corps.titre ?? nom), String(corps.brief ?? ""), article);
              return repondre({ nom }, 201);
            }
            demarrer(nom, "préparation", ["film", corps.url, dossier(nom), ...(corps.brief ? ["--brief", String(corps.brief)] : [])]);
            return repondre({ nom }, 202);
          }
        }

        // Export et import d'un projet en zip (lot W3) : la couche de stockage du studio web, ici sur le disque.
        if (morceaux[1] === "films" && ((morceaux[2] === "importer" && morceaux.length === 3 && methode === "POST") || (morceaux[3] === "exporter" && morceaux.length === 4 && methode === "GET"))) {
          return (await creerApiWeb(stockageDisque(racine))(requete)) ?? erreur("route inconnue", 404);
        }

        if (morceaux[1] === "films" && morceaux[2]) {
          const nom = morceaux[2];
          if (!NOM.test(nom) || !existsSync(dossier(nom))) return erreur("film inconnu", 404);
          const d = dossier(nom);
          const action = morceaux.slice(3).join("/");

          if (action === "" && methode === "GET") return repondre(detail(nom));
          if (action === "lint" && methode === "GET") return repondre(lint(nom));
          // Forme d'onde d'une voix ou d'une musique du film, pour la timeline (lot 3.2).
          if (action === "forme" && methode === "GET") {
            const f = url.searchParams.get("f") ?? "";
            const chemin = resolve(d, f);
            if (!/^(voix|musique)\/[\w.-]+\.(wav|mp3|aiff|m4a)$|^musique\.mp3$/.test(f) || !chemin.startsWith(resolve(d) + sep) || !existsSync(chemin)) return erreur("fichier audio inconnu", 404);
            const cle = `${chemin}|${statSync(chemin).mtimeMs}`;
            if (!formes.has(cle)) formes.set(cle, formeDOnde(chemin, Number(url.searchParams.get("cases") ?? 120)));
            return repondre(formes.get(cle));
          }

          if (action === "" && methode === "DELETE") {
            if (travaux.has(nom)) return erreur("travail en cours, attends la fin", 409);
            mkdirSync(join(racine, ".corbeille"), { recursive: true });
            renameSync(d, join(racine, ".corbeille", `${nom}-${Date.now()}`));
            return repondre({ ok: true });
          }

          if (action === "dupliquer" && methode === "POST") {
            let copie = `${nom}-copie`.slice(0, 80);
            for (let i = 2; existsSync(dossier(copie)); i++) copie = `${nom}-copie-${i}`.slice(0, 80);
            cpSync(d, dossier(copie), { recursive: true, filter: (f) => !/travail\.log$|rendu\.(debut|log)$|[\\/]\.couts[.-]/.test(f) });
            // Même règle que `ms copier` : les dépenses de l'original ne sont pas recomptées, le plafond réglé reste.
            if (existsSync(join(d, "couts.json"))) writeFileSync(join(dossier(copie), "couts.json"), JSON.stringify(coutsDeCopie(lireCouts(d), nom), null, 2));
            return repondre({ nom: copie }, 201);
          }

          // Plafond de dépense du modèle, pour ce film (null : celui par défaut) ; relu par le moteur avant chaque appel,
          // donc aussi pendant un travail : écrit à côté puis renommé, jamais lu à moitié.
          if (action === "plafond" && methode === "PUT") {
            const { plafond } = await requete.json() as { plafond?: unknown };
            const f = join(d, "projet.json");
            let texte: string;
            try { texte = reglerPlafond(lireTexte(f), plafond); } catch (e) { return erreur((e as Error).message); }
            writeFileSync(`${f}.tmp`, texte);
            renameSync(`${f}.tmp`, f);
            return repondre({ ok: true });
          }

          if (action === "fichiers" && methode === "POST") {
            const formulaire = await requete.formData();
            const fichier = formulaire.get("fichier");
            const type = formulaire.get("type") === "logo" ? "logo" : "image";
            if (!(fichier instanceof File)) return erreur("fichier attendu (champ « fichier »)");
            const ext = (fichier.name.match(/\.(png|jpe?g|webp|svg)$/i)?.[1] ?? "").toLowerCase();
            if (!ext) return erreur("image attendue : png, jpg, webp ou svg");
            const etude = lireJson(join(d, "etude.json"));
            let chemin: string;
            if (type === "logo") {
              for (const f of readdirSync(d)) if (/^logo\.(png|jpe?g|webp|svg)$/.test(f)) rmSync(join(d, f));
              chemin = `logo.${ext}`;
              await Bun.write(join(d, chemin), fichier);
              if (etude) { etude.logo = chemin; etude.logoFond = null; }
              const sb = lireJson(join(d, "storyboard.json"));
              if (sb) { sb.da.logo = chemin; sb.da.logoFond = null; writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb, null, 2)); }
            } else {
              mkdirSync(join(d, "images"), { recursive: true });
              chemin = `images/${slug(fichier.name.replace(/\.[^.]+$/, "")) || "image"}-${Date.now()}.${ext}`;
              await Bun.write(join(d, chemin), fichier);
              if (etude) etude.images = [...(etude.images ?? []), { image: chemin, alt: fichier.name.replace(/\.[^.]+$/, "") }];
            }
            if (etude) writeFileSync(join(d, "etude.json"), JSON.stringify(etude, null, 2));
            return repondre({ chemin }, 201);
          }

          if (action === "storyboard" && methode === "PUT") {
            // Écriture concurrente (lot 5.5) : le studio envoie la date du storyboard qu'il a lu ; s'il a changé
            // depuis (MCP, CLI, autre onglet), l'écriture est refusée plutôt que d'écraser ce travail.
            const lu = requete.headers.get("x-date-storyboard");
            if (lu && existsSync(join(d, "storyboard.json")) && Math.abs(Number(lu) - statSync(join(d, "storyboard.json")).mtimeMs) > 1) {
              return erreur("le storyboard a changé ailleurs depuis son ouverture (MCP, CLI ou autre fenêtre) : recharge la page avant d’enregistrer", 409);
            }
            try {
              const { film, ajustements } = preparerFilm(await requete.json());
              const manquants = fichiersManquants(film, d, { libresAEcrire: true });
              if (manquants.length) return erreur(`storyboard refusé : ${manquants.join(" ; ")}`);
              const propre = sansCodes(film);
              writeFileSync(join(d, "storyboard.json"), JSON.stringify(propre, null, 2));
              writeFileSync(join(d, "STORYBOARD.md"), storyboardMarkdown(propre, ajustements));
              return repondre({ film: propre, ajustements });
            } catch (e) {
              return erreur((e as Error).message);
            }
          }

          if (travaux.has(nom) && methode === "POST") return erreur(`travail en cours : ${travaux.get(nom)!.type}`, 409);

          // Voix gratuite (lot 0.6) : la fenêtre du studio synthétise (Piper) ; elle demande ce qu'il y a à dire, dépose
          // chaque fichier, puis lance le travail « voix » qui relit les durées et date les mots des sous-titres.
          if (action === "voix-a-dire" && methode === "GET") {
            const reglage = url.searchParams.get("voix");
            const [moteur, ...nomVoix] = (reglage ?? "").split(":");
            return repondre(await voixADire(d, reglage ? { moteur: moteur as "mac" | "elevenlabs" | "gratuite", voix: nomVoix.join(":") } : undefined));
          }
          if (/^voix\/[^/]+$/.test(action) && methode === "PUT") {
            const cle = /^voix\/([0-9a-f]{12})\.wav$/.exec(action)?.[1];
            if (!cle) return erreur("nom de voix attendu : voix/<12 caractères hexadécimaux>.wav");
            const octets = new Uint8Array(await requete.arrayBuffer());
            if (octets.byteLength > 50 * 1024 * 1024 || dureeWav(octets) === null) return erreur("voix : un WAV de 50 Mo au plus est attendu");
            mkdirSync(join(d, "voix"), { recursive: true });
            await Bun.write(join(d, "voix", `${cle}.wav`), octets);
            return repondre({ ok: true }, 201);
          }

          if (action === "voix" && methode === "POST") {
            const { voixOff } = await requete.json().catch(() => ({}));
            if (voixOff && (!["mac", "elevenlabs", "gratuite"].includes(voixOff.moteur) || !voixOff.voix)) return erreur("voix : moteur mac, elevenlabs ou gratuite, et un nom de voix");
            demarrer(nom, "voix off", ["voix", d, ...(voixOff ? ["--voix", `${voixOff.moteur}:${voixOff.voix}`] : [])]);
            return repondre({ ok: true }, 202);
          }

          if (action === "storyboard/regenerer" && methode === "POST") {
            const { brief = "" } = await requete.json().catch(() => ({}));
            const projet = lireJson(join(d, "projet.json"));
            if (projet?.sansSite) etudeSansSite(d, String(projet.titre ?? nom), String(brief || projet.brief || ""));
            demarrer(nom, "storyboard", ["storyboard", d, ...(brief ? ["--brief", String(brief)] : [])]);
            return repondre({ ok: true }, 202);
          }

          // Écrire (ou réécrire) la scène n en scène libre ; `inserer` : nouvelle scène avant la scène n.
          const libre = action.match(/^scenes\/(\d+)\/libre$/);
          if (libre && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            const { intention = "", inserer = false } = await requete.json().catch(() => ({}));
            const n = Number(libre[1]);
            const total = lireJson(join(d, "storyboard.json"))?.scenes?.length ?? 0;
            if (n < 1 || n > total) return erreur(`position ${n} hors du film (1 à ${total})`);
            if (String(intention).trim().length < 10) return erreur("intention : décrire ce que la scène montre (10 caractères au moins)");
            demarrer(nom, "scène libre", ["libre", d, String(n), String(intention).trim().slice(0, 600), ...(inserer ? ["--inserer"] : [])]);
            return repondre({ ok: true }, 202);
          }

          // Modifier la scène n en le demandant (lot 3.1) : en arrière-plan (Claude, contrôles, mise en page).
          const demande = action.match(/^scenes\/(\d+)\/demande$/);
          if (demande && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            const { texte = "" } = await requete.json().catch(() => ({}));
            const n = Number(demande[1]);
            const total = lireJson(join(d, "storyboard.json"))?.scenes?.length ?? 0;
            if (n < 1 || n > total) return erreur(`position ${n} hors du film (1 à ${total})`);
            if (String(texte).trim().length < 3) return erreur("demande vide : écrire ce qu'il faut changer");
            const globale = demandeGlobale(String(texte));
            if (globale) return erreur(`cette demande touche tout le film : ${globale}`);
            demarrer(nom, "modification", ["demande", d, String(n), String(texte).trim().slice(0, 500)]);
            return repondre({ ok: true }, 202);
          }
          // Trois réécritures de l'accroche à comparer (lot B5) : le storyboard ne change pas, le choix se fait dans la page.
          const variantes = action.match(/^scenes\/(\d+)\/variantes$/);
          if (variantes && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            if (!peutVarier(lireJson(join(d, "storyboard.json"))?.scenes ?? [], Number(variantes[1]) - 1)) return erreur("les variantes se demandent sur l'accroche du film");
            demarrer(nom, "variantes", ["variantes", d, variantes[1]]);
            return repondre({ ok: true }, 202);
          }
          // Trois directions visuelles à comparer (lot B2), sur demande : même règle, le film attend le choix.
          if (action === "directions" && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            if (!existsSync(join(d, "storyboard.json"))) return erreur("ce film n'a pas encore de storyboard");
            demarrer(nom, "directions", ["directions", d]);
            return repondre({ ok: true }, 202);
          }
          // Images et plans générés (lot 5.4) : 3 candidats en arrière-plan, puis le choix d'un candidat.
          const generer = action.match(/^scenes\/(\d+)\/generer$/);
          if (generer && methode === "POST") {
            const { type = "image", intention = "" } = await requete.json().catch(() => ({}));
            const s = lireJson(join(d, "storyboard.json"))?.scenes?.[Number(generer[1]) - 1];
            if (s?.type !== "image" && s?.type !== "video") return erreur("seules les scènes image et vidéo se génèrent");
            demarrer(nom, "génération", ["generer", d, generer[1], type === "plan" ? "plan" : "image", ...(intention ? ["--intention", String(intention).slice(0, 400)] : [])]);
            return repondre({ ok: true }, 202);
          }
          const choisir = action.match(/^scenes\/(\d+)\/choisir$/);
          if (choisir && methode === "POST") {
            const { chemin = "" } = await requete.json().catch(() => ({}));
            const { choisirCandidat } = await import("../medias/generer");
            try { choisirCandidat(d, Number(choisir[1]) - 1, String(chemin)); return repondre({ ok: true }); } catch (e) { return erreur((e as Error).message); }
          }

          // Enregistrer l'étude du film comme kit de marque (lot 5.1).
          if (action === "marque" && methode === "POST") {
            const { slug = "" } = await requete.json().catch(() => ({}));
            const m = await import("../marques/marque");
            try { m.marqueDepuisEtude(d, String(slug), marques); return repondre({ slug }, 201); } catch (e) { return erreur((e as Error).message); }
          }

          // Doubler le film dans une autre langue (lot 3.3) : une copie <nom>-<langue>, préparée en arrière-plan.
          if (action === "doubler" && methode === "POST") {
            const { langue = "" } = await requete.json().catch(() => ({}));
            if (!["fr", "en", "es", "de", "it"].includes(langue)) return erreur("langue : fr, en, es, de ou it");
            const cible = `${nom}-${langue}`.slice(0, 80);
            if (existsSync(dossier(cible))) return erreur(`la version « ${cible} » existe déjà`, 409);
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            demarrer(nom, "doublage", ["doubler", d, langue]);
            return repondre({ nom: cible }, 202);
          }
          // Film de référence (lot 5.6) : lien ou fichier déjà déposé dans le film, analysé en arrière-plan.
          if (action === "reference" && methode === "POST") {
            const { source = "" } = await requete.json().catch(() => ({}));
            if (!/^https?:\/\/\S+$/.test(String(source))) return erreur("lien vidéo attendu (http ou https)");
            demarrer(nom, "référence", ["reference", d, String(source)]);
            return repondre({ ok: true }, 202);
          }
          const revenir = action.match(/^versions\/(\d+)\/revenir$/);
          if (revenir && methode === "POST") {
            try { revenirAVersion(d, Number(revenir[1])); return repondre({ message: `storyboard de la version ${revenir[1]} remis` }); } catch (e) { return erreur((e as Error).message); }
          }
          if (action === "annuler" && methode === "POST") {
            try { return repondre({ message: annulerDerniere(d) }); } catch (e) { return erreur((e as Error).message); }
          }

          // Garder la scène libre n dans la bibliothèque (Claude écrit ses métadonnées ; à valider ensuite).
          const garder = action.match(/^scenes\/(\d+)\/bibliotheque$/);
          if (garder && methode === "POST") {
            const s = lireJson(join(d, "storyboard.json"))?.scenes?.[Number(garder[1]) - 1];
            if (s?.type !== "libre" || !s.fichier) return erreur("seule une scène libre écrite se garde dans la bibliothèque");
            demarrer(nom, "bibliothèque", ["bibliotheque", "ajouter", d, garder[1]]);
            return repondre({ ok: true }, 202);
          }

          if (action === "rendu" && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            const { musique, format, qualite, sousTitres, bruitages, qualiteMaximale, tousFormats } = await requete.json().catch(() => ({}));
            if (musique && musique !== "generee" && !lireMusiques()[musique]) return erreur(`musique inconnue « ${musique} »`);
            if (format && !["16:9", "4:5", "1:1", "9:16"].includes(format)) return erreur("format : 16:9, 4:5, 1:1 ou 9:16");
            if (qualite && !["720p", "1080p", "4k"].includes(qualite)) return erreur("qualité : 720p, 1080p ou 4k");
            // Les quatre formats l'un après l'autre, copiés dans exports/ (un seul travail, donc un seul rendu à la fois).
            if (tousFormats === true) {
              demarrer(nom, "rendu", ["rendre", d, "--tous-formats", ...(musique ? ["--musique", musique] : []), ...(qualite ? ["--qualite", qualite] : [])]);
              return repondre({ ok: true }, 202);
            }
            demarrer(nom, "rendu", ["rendre", d, ...(musique ? ["--musique", musique] : []), ...(format ? ["--format", format] : []), ...(qualite ? ["--qualite", qualite] : []), ...(sousTitres === true ? ["--sous-titres"] : sousTitres === false ? ["--sans-sous-titres"] : []),
              ...(bruitages === true ? ["--bruitages"] : bruitages === false ? ["--sans-bruitages"] : []),
              // Qualité maximale (décision d'Alexis du 8/12) : moteur web et capture HTML-in-canvas, sur demande seulement.
              ...(qualiteMaximale === true ? ["--moteur", "web", "--html-in-canvas"] : [])]);
            return repondre({ ok: true }, 202);
          }

          // Film gardé comme modèle (lot C3) : sa structure seulement.
          if (action === "modele" && methode === "POST") {
            const { nom: nomModele } = await requete.json().catch(() => ({}));
            try { return repondre(enregistrerModele(d, String(nomModele ?? ""), mesModeles), 201); } catch (e) { return erreur((e as Error).message); }
          }
          // Pack de lancement et scène seule (lot C1) : un travail chacun, qui occupe le rendu.
          if (action === "pack" && methode === "GET") {
            const fichiers = fichiersDuPack(d);
            if (!fichiers.length) return erreur("pack absent : prépare-le d'abord", 404);
            return new Response(ecrireZip(fichiers.map((f) => ({ chemin: f.nom, donnees: new Uint8Array(readFileSync(join(d, f.fichier))) }))),
              { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${nom}-pack.zip"` } });
          }
          if (action === "pack" && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            if (!existsSync(join(d, "film.mp4"))) return erreur("pack : rendre le film d'abord");
            demarrer(nom, "pack", ["pack", d]);
            return repondre({ ok: true }, 202);
          }
          const seule = action.match(/^scenes\/(\d+)\/exporter$/);
          if (seule && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            const { webm } = await requete.json().catch(() => ({}));
            const total = lireJson(join(d, "storyboard.json"))?.scenes?.length ?? 0;
            if (Number(seule[1]) < 1 || Number(seule[1]) > total) return erreur(`position ${seule[1]} hors du film (1 à ${total})`);
            demarrer(nom, "export", ["exporter", d, "--scene", seule[1], ...(webm === true ? ["--webm"] : [])]);
            return repondre({ ok: true }, 202);
          }

          // Contrôle de mise en page à la demande : un navigateur de rendu, donc soumis à la règle « un seul à la fois ».
          if (action === "lint" && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            if (!existsSync(join(d, "storyboard.json"))) return erreur("pas encore de storyboard à contrôler");
            demarrer(nom, "contrôle", ["lint", d]);
            return repondre({ ok: true }, 202);
          }

          if ((action === "visite" || action === "ecran") && methode === "POST") {
            const { secondes = 12 } = await requete.json().catch(() => ({}));
            const s = Math.min(60, Math.max(3, Number(secondes) || 12));
            const etude = lireJson(join(d, "etude.json"));
            if (action === "visite" && !etude?.url) return erreur("pas d'URL étudiée pour ce film");
            demarrer(nom, action === "visite" ? "visite du site" : "enregistrement de l'écran",
              action === "visite" ? ["visite", etude.url, d, "--secondes", String(s)] : ["ecran", d, "--secondes", String(s)]);
            return repondre({ ok: true }, 202);
          }

          // Prise face caméra (lot 5.7) : déposée, puis montée en arrière-plan (transcription, coupes, repères).
          if (action === "facecam" && methode === "POST") {
            if (renduEnCours) return erreur(`un rendu est déjà en cours (${renduEnCours}) : un seul à la fois`, 409);
            const formulaire = await requete.formData();
            const fichier = formulaire.get("fichier");
            if (!(fichier instanceof File) || !/\.(mp4|mov|m4v)$/i.test(fichier.name)) return erreur("prise attendue : mp4, mov ou m4v (champ « fichier »)");
            mkdirSync(join(d, "facecam"), { recursive: true });
            const depot = join(d, "facecam", `depot${extname(fichier.name).toLowerCase()}`);
            await Bun.write(depot, fichier);
            demarrer(nom, "face caméra", ["facecam", d, depot]);
            return repondre({ ok: true }, 202);
          }

          if (action === "videos" && methode === "POST") {
            const formulaire = await requete.formData();
            const fichier = formulaire.get("fichier");
            if (!(fichier instanceof File)) return erreur("fichier vidéo attendu (champ « fichier »)");
            const base = fichier.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";
            mkdirSync(join(d, "videos"), { recursive: true });
            const temp = join(d, "videos", `.${base}-${Date.now()}`);
            await Bun.write(temp, fichier);
            return repondre({ video: importerVideo(temp, d, `${base}-${Date.now()}`) }, 201);
          }
        }
        return erreur("route inconnue", 404);
      } catch (e) {
        return erreur((e as Error).message, 500);
      }
    }

    // Cadre des scènes libres (lot 0.4) : page sans jeton, CSP sans connexion et sans origine (sandbox).
    if (ui && methode === "GET" && url.pathname === CHEMIN_CADRE) {
      return new Response(PAGE_CADRE, { headers: {
        "content-type": "text/html; charset=utf-8", "content-security-policy": politiqueCadre(url.origin),
        "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-cache",
      } });
    }
    // Interface : fichiers construits de ui/dist, index.html par défaut, le jeton du lancement posé dans sa tête.
    if (ui && methode === "GET") {
      const relatif = url.pathname === "/" || !extname(url.pathname) ? "index.html" : decodeURIComponent(url.pathname.slice(1));
      if (relatif !== "index.html") return servirFichier(ui, relatif, requete);
      const page = join(ui, "index.html");
      if (!existsSync(page)) return new Response("introuvable", { status: 404 });
      const html = readFileSync(page, "utf8").replace(/<head>/i, `<head>\n    <meta name="ms-jeton" content="${jeton}">`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    }
    return new Response("introuvable", { status: 404 });
  };
}
