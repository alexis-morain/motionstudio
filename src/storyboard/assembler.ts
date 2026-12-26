// Storyboard : la partie pure (lot W7), partagée par le moteur (generer.ts, disque) et le studio web (OPFS). Réponse
// de Claude lue, assemblée avec l'étude, puis contrôlée : schéma, nombre de scènes libres, chiffres, citations et noms
// sourcés, mots bannis, durée visée. Une erreur porte la raison en clair, renvoyée telle quelle au modèle.
import { z } from "zod";
import { cibleDuree, type ChoixDuree } from "../modeles";
import { dureeFilmImages, film, FPS, type Film } from "../film/schema";
import type { Etude } from "../etude/etudier";
import { preparerFilm } from "../film/preparation";
import { abregerEtiquette } from "./abreger";
import { budgetMotsVoix, chiffresNonSources, citationsNonSources, debitVoix, dureeVoixEstimee, motsBannis, nomsHorsCapture } from "./controles";
import type { MarquePrompt } from "../prompts/marque";
import { texteBriefGuide, type BriefGuide } from "./brief";

export function extraireJson(texte: string): unknown {
  const debut = texte.indexOf("{");
  if (debut < 0) throw new Error("aucun objet JSON dans la réponse");
  let profondeur = 0;
  let chaine = false;
  for (let i = debut; i < texte.length; i++) {
    const c = texte[i];
    if (chaine) {
      if (c === "\\") i++;
      else if (c === '"') chaine = false;
    } else if (c === '"') chaine = true;
    else if (c === "{") profondeur++;
    else if (c === "}" && --profondeur === 0) return JSON.parse(texte.slice(debut, i + 1));
  }
  throw new Error("objet JSON incomplet dans la réponse");
}

// Longueur maximale d'une étiquette de graphique (schéma : ligne(24)).
const ETIQUETTE_MAX = 24;

export type EtudeDA = Pick<Etude, "palette" | "police" | "logo" | "captures" | "exemple"> & { sections?: Etude["sections"]; images?: Etude["images"]; logoFond?: string | null; charte?: Etude["charte"]; sombre?: Etude["sombre"] };
export type Reglages = { format?: Film["format"]; maquettes?: Film["maquettes"]; voixOff?: Film["voixOff"] } & Partial<Pick<Film, "bruitages" | "sousTitres" | "tempsForts">>;

// `notes` : reçoit ce que l'assemblage a changé de lui-même (étiquettes de graphique abrégées).
export function assembler(etude: EtudeDA, sortie: unknown, reglages: Reglages = {}, notes: string[] = []): Film {
  const brut = z.object({ scenes: z.array(z.record(z.string(), z.unknown())) }).parse(sortie);
  const section = (n: unknown) => {
    const x = etude.sections?.[Number(n) - 1];
    if (!x) throw new Error(`la carte désigne la section ${String(n)}, qui n'existe pas (sections 1 à ${etude.sections?.length ?? 0})`);
    return x.image;
  };
  const image = (n: unknown) => {
    const x = etude.images?.find((i) => i.image === n) ?? etude.images?.[Number(n) - 1];
    if (!x) throw new Error(`la scène image désigne l'image ${String(n)}, qui n'existe pas (images 1 à ${etude.images?.length ?? 0})`);
    return x.image;
  };
  const captures = () => {
    if (!etude.captures) throw new Error("pas de capture de site pour ce film : n'utilise ni « site », ni « mobile », ni « appareils »");
    return etude.captures;
  };
  // Le modèle désigne la page exemple par ses chemins (exemple/captures/…) ; sinon, captures du site principal.
  const de = (demande: unknown) => {
    if (!String(demande ?? "").startsWith("exemple/")) return captures();
    if (!etude.exemple) throw new Error("pas de page exemple pour ce film : n'utilise pas exemple/captures/…");
    return etude.exemple.captures;
  };
  // Nom de champ recopié à la place du nom : le modèle écrit parfois « Marque » dans l'ouverture (vu sur un film de marque).
  const GENERIQUE = /^(la |the )?(marque|nom|nom de la marque|brand|brand name|name)$/i;
  const vraiNom = brut.scenes.map((s) => (s.type === "fin" ? s.marque : null)).find((n): n is string => typeof n === "string" && !!n.trim() && !GENERIQUE.test(n.trim()));
  const scenes = brut.scenes.map((s) => {
    if (s.type === "ouverture" && vraiNom && typeof s.nom === "string" && GENERIQUE.test(s.nom.trim())) {
      notes.push(`ouverture : « ${s.nom} » remplacé par « ${vraiNom} »`);
      return { ...s, nom: vraiNom };
    }
    if (s.type === "site") return { ...s, capture: de(s.capture).desktop };
    if (s.type === "mobile") return { ...s, capture: de(s.capture).mobile };
    if (s.type === "appareils") return { ...s, desktop: de(s.desktop ?? s.mobile).desktop, mobile: de(s.mobile ?? s.desktop).mobile };
    if (s.type === "image") return { ...s, image: image(s.image) };
    if (s.type === "graphique" && Array.isArray(s.series)) {
      return { ...s, series: s.series.map((x: { etiquette?: unknown }) => {
        if (typeof x?.etiquette !== "string") return x;
        const etiquette = abregerEtiquette(x.etiquette, ETIQUETTE_MAX);
        if (etiquette !== x.etiquette.trim()) notes.push(`étiquette de graphique abrégée : « ${x.etiquette} » → « ${etiquette} »`);
        return { ...x, etiquette };
      }) };
    }
    if (s.type === "libre") {
      // Code et fichier sont posés par le moteur, jamais par le storyboard ; les props seulement pour une entrée de la
      // bibliothèque (ses emplacements remplis), sinon la boucle des scènes libres les écrit.
      const { code: _c, fichier: _f, props, ...demande } = s;
      return s.bibliotheque ? { ...demande, props } : demande;
    }
    if (s.type === "sections" && Array.isArray(s.cartes)) {
      return { ...s, cartes: s.cartes.map((c: { image: unknown; legende: unknown }) => ({ ...c, image: section(c.image) })) };
    }
    return s;
  });
  return film.parse({ da: { ...etude.palette, ...(etude.charte ?? {}), police: etude.police, logo: etude.logo, logoFond: etude.logoFond ?? null, ...(etude.sombre?.fond ? { sombre: etude.sombre } : {}) }, scenes, ...reglages });
}

export const MAX_LIBRES = 2;

export type OptionsControle = { modele?: string; voix?: boolean; duree?: ChoixDuree; reglages?: Reglages };

// Textes contre lesquels les chiffres, citations et noms sont contrôlés : `sources` (site, brief, marque, brief guidé,
// page exemple) et `texteDuSite` (le site capturé seul : un nom posé sur une capture doit en venir).
export function sourcesStoryboard(etude: Etude, brief: string, marque: { sources: string; kit?: MarquePrompt | null }, guide: BriefGuide) {
  const ex = etude.exemple;
  const texteExemple = ex ? `${ex.texteSource ?? ""} ${ex.titre ?? ""} ${ex.description ?? ""} ${ex.h1 ?? ""} ${(ex.h2 ?? []).join(" ")} ${ex.url}` : "";
  return {
    sources: `${etude.texteSource} ${etude.titre} ${etude.description} ${brief} ${marque.sources} ${texteBriefGuide(guide)} ${texteExemple}`,
    texteDuSite: `${etude.texteSource ?? ""} ${etude.titre ?? ""} ${etude.description ?? ""} ${etude.h1 ?? ""} ${(etude.h2 ?? []).join(" ")} ${etude.url ?? ""} ${marque.kit?.nom ?? ""}`,
    exemple: ex ? { texte: texteExemple, url: ex.url } : undefined,
  };
}

/**
 * Réponse de Claude → film assemblé et contrôlé, ou erreur avec les raisons. `emplacements` : contrôle des emplacements
 * de la bibliothèque (moteur seulement ; le studio web n'a pas de bibliothèque). Rien n'est écrit.
 */
export function verifierStoryboard(etude: Etude, texte: string, o: OptionsControle, ctx: ReturnType<typeof sourcesStoryboard>,
  notes: string[] = [], emplacements?: (f: Film) => string[]): Film {
  const f = assembler(etude, extraireJson(texte), o.reglages, notes);
  const libres = f.scenes.filter((s) => s.type === "libre").length;
  if (libres > MAX_LIBRES) throw new Error(`${libres} scènes libres : ${MAX_LIBRES} au plus, et seulement si aucun gabarit ne convient`);
  const problemes = [
    ...chiffresNonSources(f, ctx.sources).map((n) => `le chiffre « ${n} » n'apparaît pas dans le site ni dans le brief`),
    ...motsBannis(f).map((m) => `mot banni : « ${m} »`),
    ...citationsNonSources(f, ctx.sources).map((c) => `la citation « ${c} » n'est pas recopiée mot pour mot depuis le site`),
    ...nomsHorsCapture(f, ctx.texteDuSite, ctx.exemple).map(({ scene, nom, url }) => `scène ${scene} : « ${nom} » est écrit sur la capture de ${url || etude.url || "ce site"}, qui n'est pas son site ; ne nomme sur une capture que le site capturé (ailleurs, une accroche ou des points)`),
  ];
  if (libres && emplacements) problemes.push(...emplacements(f));
  if (problemes.length) throw new Error(problemes.join(" ; "));
  // Durée visée (modèle ou choix d'Alexis), contrôlée avant d'écrire les scènes libres, qui coûtent cher.
  // Sans voix seulement : avec une voix, la durée suit la voix, inconnue avant la synthèse.
  const cible = cibleDuree(o.modele ?? "lancement", o.duree);
  const estimee = dureeFilmImages(preparerFilm(f).film) / FPS;
  if (!o.voix && estimee > cible[1] * 1.2) {
    throw new Error(`film de ${estimee.toFixed(1)} s pour une cible de ${cible[0]} à ${cible[1]} s : moins de scènes, textes plus courts`);
  }
  if (o.voix) {
    // Chaque scène dure au moins sa voix estimée, plus le temps d'entrée (0,25 s) et un souffle.
    const debit = debitVoix(o.reglages?.voixOff);
    const parle = preparerFilm(f).film;
    const allonge = { ...parle, scenes: parle.scenes.map((x) => ({ ...x, duree: Math.max(x.duree, x.voix?.texte ? dureeVoixEstimee(x.voix.texte, debit) + 0.6 : 0) })) } as Film;
    const avecVoix = dureeFilmImages(allonge) / FPS;
    if (avecVoix > cible[1] * 1.1) {
      throw new Error(`voix trop longues : film estimé à ${avecVoix.toFixed(1)} s pour une cible de ${cible[0]} à ${cible[1]} s ; vise environ ${budgetMotsVoix(cible[1], debit)} mots de voix off en tout`);
    }
  }
  if (!o.voix && o.duree && o.duree !== "auto" && estimee < cible[0] * 0.8) {
    throw new Error(`film de ${estimee.toFixed(1)} s pour une cible de ${cible[0]} à ${cible[1]} s : ajoute des scènes`);
  }
  return f;
}

/** Raison d'un refus, lisible : message d'un schéma zod mis en forme, sinon le message. */
export const raisonRefus = (e: unknown) => (e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error)?.message ?? e));
