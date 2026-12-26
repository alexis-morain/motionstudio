// Projets du studio web (lot W7), partie légère (servie aussi par le service worker, sans React ni Remotion) : création
// d'un projet sans site, travail en cours mené par la page (marque et journal dans le projet), annulation d'une retouche.
import { lireArticle } from "../etude/article";
import { langueDuTexte } from "../langue/langue";
import { FICHIER_FIL, filDepuis, marquerAnnulee } from "../storyboard/fil-demandes";
import { lireDuree } from "../modeles";
import { preparerFilm, sansCodes } from "../film/preparation";
import type { Film } from "../film/schema";
import type { Etude } from "../etude/etudier";
import { lireBriefGuide } from "../storyboard/brief";
import { storyboardMarkdown } from "../storyboard/markdown";
import { couperPhrase } from "../progres";
import { nomDepuisUrl } from "../lot";
import { lireJson, lireTexte, NOM_PROJET, type Stockage } from "../stockage/stockage";

export type Journal = (ligne: string) => void;
export const ecrireJson = (s: Stockage, nom: string, chemin: string, v: unknown) => s.ecrire(nom, chemin, JSON.stringify(v, null, 2));

// ─── Travail en cours (marque et journal dans le projet) ───────────────────

export const FICHIER_TRAVAIL = "web/travail.json";
export const JOURNAL = "travail.log";

/**
 * Lance un travail sur un projet : marque `web/travail.json` (type, début, dernière nouvelle), journal `travail.log`
 * (une ligne par étape, lu par le studio), marque retirée à la fin. Un travail déjà en cours (marque récente) : refus.
 */
export async function avecTravail<T>(s: Stockage, nom: string, type: string, f: (journal: Journal) => Promise<T>, maintenant = () => Date.now()): Promise<T> {
  const en = await lireJson<{ type: string; maj: number }>(s, nom, FICHIER_TRAVAIL);
  if (en && maintenant() - en.maj < DELAI_TRAVAIL_MS) throw new Error(`ce film est déjà en cours (${en.type})`);
  const debut = new Date(maintenant()).toISOString();
  let lignes: string[] = [];
  let file: Promise<unknown> = Promise.resolve();
  const ecrire = () => { file = file.then(() => Promise.all([s.ecrire(nom, JOURNAL, lignes.join("\n") + "\n"), ecrireJson(s, nom, FICHIER_TRAVAIL, { type, debut, maj: maintenant() })])).catch(() => {}); return file; };
  lignes = [];
  await ecrire();
  const journal: Journal = (l) => { lignes.push(l); void ecrire(); };
  // Marque tenue à jour pendant un long appel (sinon le studio la croirait abandonnée).
  const veille = setInterval(() => void ecrire(), 10_000);
  try {
    return await f(journal);
  } catch (e) {
    journal(`échec : ${couperPhrase(String((e as Error)?.message ?? e), 600)}`);
    throw e;
  } finally {
    clearInterval(veille);
    await file;
    await s.supprimer(nom, FICHIER_TRAVAIL);
  }
}
// Au-delà, la marque est celle d'un onglet fermé en plein travail : ignorée.
export const DELAI_TRAVAIL_MS = 45_000;

export async function travailEnCours(s: Stockage, nom: string, maintenant = Date.now()): Promise<{ type: string; debut: string } | null> {
  const en = await lireJson<{ type: string; debut: string; maj: number }>(s, nom, FICHIER_TRAVAIL);
  return en && maintenant - en.maj < DELAI_TRAVAIL_MS ? { type: en.type, debut: en.debut } : null;
}

// ─── Projet sans site : création ───────────────────────────────────────────

export type CorpsCreation = { titre?: string; brief?: string; modele?: string; format?: string; maquettes?: string; voixOff?: Film["voixOff"]; duree?: unknown; langue?: string; briefGuide?: unknown; article?: unknown; nom?: string };

const slug = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
export const CHEMIN_FIGTREE = "polices/figtree-variable.woff2";

/** Crée un projet sans site (brief seul) : projet.json et l'étude minimale (palette neutre, Figtree), comme le Mac. */
export async function creerProjetSansSite(s: Stockage, c: CorpsCreation, police: Blob, modeles: Record<string, { format: string }>): Promise<string> {
  const titre = String(c.titre ?? "").trim();
  const brief = String(c.brief ?? "").trim();
  const article = lireArticle(c.article);
  if (!titre && !brief) throw new Error("un titre ou un brief est attendu");
  const modele = c.modele ?? "lancement";
  if (!modeles[modele]) throw new Error(`modèle inconnu « ${modele} »`);
  if (c.format && !["16:9", "4:5", "1:1", "9:16"].includes(c.format)) throw new Error("format : 16:9, 4:5, 1:1 ou 9:16");
  if (c.maquettes && !["plat", "3d"].includes(c.maquettes)) throw new Error("maquettes : plat ou 3d");
  const duree = lireDuree(c.duree);
  const briefGuide = lireBriefGuide(c.briefGuide);
  const voulu = (c.nom ? String(c.nom) : slug(titre || brief)) || "projet";
  if (!NOM_PROJET.test(voulu)) throw new Error("nom de film : minuscules, chiffres et tirets");
  const pris = new Set(await s.projets());
  let nom = voulu.slice(0, 80);
  for (let i = 2; pris.has(nom); i++) nom = `${voulu.slice(0, 74)}-${i}`;
  await ecrireJson(s, nom, "projet.json", {
    url: "", sansSite: true, titre: titre || null, brief, modele, langue: ["fr", "en", "es", "de", "it"].includes(String(c.langue)) ? c.langue : undefined,
    ...(Object.keys(briefGuide).length ? { briefGuide } : {}),
    format: c.format ?? modeles[modele].format, maquettes: c.maquettes ?? "plat", voixOff: c.voixOff ?? null, duree,
  });
  await s.ecrire(nom, CHEMIN_FIGTREE, police);
  const texteSource = [brief, article?.texte].filter(Boolean).join("\n");
  const etude: Etude = {
    url: "", date: new Date().toISOString(), langue: langueDuTexte(brief, article?.texte), titre: titre || nom, description: "", h1: "", h2: [], paragraphes: [], boutons: [],
    texteSource, ...(article ? { article } : {}), palette: { fond: "#f7f5f0", texte: "#1a1a1a", accent: "#ff5b2e" },
    police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: CHEMIN_FIGTREE }] }, policeSource: "repli",
    logo: null, logoFond: null, captures: null, images: [], sections: [], citations: [],
  } as Etude;
  await ecrireJson(s, nom, "etude.json", etude);
  return nom;
}

/**
 * Crée un projet depuis un site (lot W5) : projet.json seul, comme le studio local avant l'étude. L'étude (service,
 * Browser Run) puis le storyboard sont menés ensuite par la page (ui/src/claude-web.ts), sous la marque de travail.
 */
export async function creerProjetSite(s: Stockage, c: CorpsCreation & { url?: unknown }, modeles: Record<string, { format: string }>): Promise<string> {
  const url = String(c.url ?? "").trim();
  if (!/^https?:\/\/[^\s]+$/.test(url)) throw new Error("URL attendue (http ou https)");
  const modele = c.modele ?? "lancement";
  if (!modeles[modele]) throw new Error(`modèle inconnu « ${modele} »`);
  if (c.format && !["16:9", "4:5", "1:1", "9:16"].includes(c.format)) throw new Error("format : 16:9, 4:5, 1:1 ou 9:16");
  if (c.maquettes && !["plat", "3d"].includes(c.maquettes)) throw new Error("maquettes : plat ou 3d");
  const duree = lireDuree(c.duree);
  const briefGuide = lireBriefGuide(c.briefGuide);
  let voulu: string;
  try { voulu = c.nom ? String(c.nom) : nomDepuisUrl(url) || "site"; } catch { throw new Error("URL illisible"); }
  if (!NOM_PROJET.test(voulu)) throw new Error("nom de film : minuscules, chiffres et tirets");
  const pris = new Set(await s.projets());
  let nom = voulu.slice(0, 80);
  for (let i = 2; pris.has(nom); i++) nom = `${voulu.slice(0, 74)}-${i}`;
  await ecrireJson(s, nom, "projet.json", {
    url, sansSite: false, titre: c.titre ? String(c.titre) : null, brief: String(c.brief ?? "").trim(), modele,
    langue: ["fr", "en", "es", "de", "it"].includes(String(c.langue)) ? c.langue : undefined,
    ...(Object.keys(briefGuide).length ? { briefGuide } : {}),
    format: c.format ?? modeles[modele].format, maquettes: c.maquettes ?? "plat", voixOff: c.voixOff ?? null, duree,
  });
  // Journal de départ : le projet se voit dans la liste avant que la page lance l'étude (et reste lisible si elle échoue).
  await s.ecrire(nom, JOURNAL, `étude de ${url} à lancer par la page…\n`);
  return nom;
}

export async function ecrireStoryboard(s: Stockage, nom: string, f: Film): Promise<Film> {
  const { film, ajustements } = preparerFilm(sansCodes(f));
  await ecrireJson(s, nom, "storyboard.json", sansCodes(film));
  await s.ecrire(nom, "STORYBOARD.md", storyboardMarkdown(film, ajustements));
  return film;
}


/** Remet la version d'avant la dernière modification (comme `ms annuler`). */
export async function annulerProjet(s: Stockage, nom: string): Promise<string> {
  const versions = (await s.lister(nom)).map((f) => f.chemin).filter((x) => /^historique\/[^/]+\.json$/.test(x)).sort();
  const derniere = versions.at(-1);
  if (!derniere) throw new Error("rien à annuler");
  const { film } = preparerFilm(JSON.parse((await lireTexte(s, nom, derniere))!));
  await ecrireStoryboard(s, nom, film);
  await s.supprimer(nom, derniere);
  const fil = filDepuis(await lireTexte(s, nom, FICHIER_FIL));
  if (fil.length) await ecrireJson(s, nom, FICHIER_FIL, marquerAnnulee(fil, derniere.replace("historique/", "")));
  const quoi = derniere.match(/-scene-(\d+)\.json$/)?.[1];
  return quoi ? `modification annulée (scène ${quoi})` : "modification annulée";
}

export const nombreDeVersions = async (s: Stockage, nom: string) => (await s.lister(nom)).filter((f) => /^historique\/[^/]+\.json$/.test(f.chemin)).length;

