// Opérations du studio sur les projets, écrites une fois contre l'interface de stockage (lot W3) : liste, détail,
// enregistrement du storyboard, duplication, rendu enregistré, export et import en zip. Le studio web les appelle sur
// OPFS (src/stockage/api-web.ts, servi par le service worker) ; elles marchent aussi sur le disque (stockageDisque).
// Pur : navigateur et Bun.
import { FICHIER_FIL, filDepuis } from "../storyboard/fil-demandes";
import { lireLintProjet } from "./lint-projet";
import { fichiersDuFilm, cheminDansLeFilm, preparerFilm, sansCodes } from "../film/preparation";
import type { Film } from "../film/schema";
import { storyboardMarkdown } from "../storyboard/markdown";
import { copierProjet, lireJson, lireTexte, NOM_PROJET, type Stockage } from "./stockage";
import { ecrireZip, lireZip, sansDossierRacine } from "./zip";
import { lireCoutsProjet } from "./couts";
import { coutsDeCopie } from "../couts-commun";
import { etatPlafond } from "../claude/plafond";
import { PLAFONDS } from "../couts-commun";
import { FICHIER_TRAVAIL, JOURNAL, nombreDeVersions, travailEnCours } from "../web/projet-web";

// travail : celui que mène la page du studio web (Claude, lot W7), lu dans web/travail.json.
export type ResumeProjet = { nom: string; titre: string; url: string; format: string; etat: "vide" | "etude" | "storyboard" | "film"; travail: { type: string; debut: string } | null; miniature: string | null; modifie: number };

type Etude = { url?: string; titre?: string; langue?: string; palette?: unknown; police?: { famille?: string }; policeSource?: string; logo?: string | null; captures?: unknown; images?: unknown[]; sections?: unknown[]; citations?: unknown[] };

const media = (nom: string, chemin: string, v?: number) => `/media/${nom}/${chemin}${v ? `?v=${Math.round(v)}` : ""}`;

export async function resumeProjet(s: Stockage, nom: string): Promise<ResumeProjet | null> {
  const fichiers = await s.lister(nom);
  if (!fichiers.length) return null;
  const par = new Map(fichiers.map((f) => [f.chemin, f]));
  // Comme le studio local : un film a une étude, un storyboard ou un journal de travail (film d'un site en cours d'étude).
  if (!par.has("etude.json") && !par.has("storyboard.json") && !par.has(JOURNAL)) return null;
  const etude = await lireJson<Etude>(s, nom, "etude.json");
  const url = etude?.url ?? (etude ? "" : (await lireJson<{ url?: string }>(s, nom, "projet.json"))?.url ?? "");
  const storyboard = await lireJson<{ format?: string }>(s, nom, "storyboard.json");
  const vignette = par.get("vignette.jpg");
  return {
    nom, titre: etude?.titre ?? nom, url, format: storyboard?.format ?? "16:9",
    etat: par.has("film.mp4") ? "film" : storyboard ? "storyboard" : etude ? "etude" : "vide", travail: par.has(FICHIER_TRAVAIL) ? await travailEnCours(s, nom) : null,
    miniature: vignette ? media(nom, "vignette.jpg", vignette.modifie) : par.has("planche.png") ? media(nom, "planche.png") : par.has("captures/desktop.png") ? media(nom, "captures/desktop.png") : null,
    modifie: Math.max(...fichiers.map((f) => f.modifie)),
  };
}

export async function listerProjets(s: Stockage): Promise<ResumeProjet[]> {
  const r = await Promise.all((await s.projets()).map((n) => resumeProjet(s, n)));
  return r.filter((x): x is ResumeProjet => !!x).sort((a, b) => b.modifie - a.modifie);
}

// Détail d'un projet, au format attendu par le studio (ui/src/api.ts, Detail).
export async function detailProjet(s: Stockage, nom: string, plafonds: { modele?: string; images?: string } = {}) {
  const r = await resumeProjet(s, nom);
  if (!r) return null;
  const fichiers = await s.lister(nom);
  const etude = await lireJson<Etude>(s, nom, "etude.json");
  const storyboard = await lireJson<{ scenes?: { type?: string; fichier?: string }[] }>(s, nom, "storyboard.json");
  const codes: Record<string, string> = {};
  for (const sc of storyboard?.scenes ?? []) {
    if (sc.type !== "libre" || typeof sc.fichier !== "string" || !/^libres\/[a-z0-9-]+\.tsx$/.test(sc.fichier)) continue;
    const t = await lireTexte(s, nom, sc.fichier);
    if (t !== null) codes[sc.fichier] = t;
  }
  const versions = (await Promise.all(fichiers.filter((f) => /^rendus\/v\d+\/rendu\.json$/.test(f.chemin)).map(async (f) => {
    const j = await lireJson<Record<string, unknown>>(s, nom, f.chemin) ?? {};
    return { n: Number(f.chemin.split("/")[1].slice(1)), date: new Date(f.modifie).toISOString(), format: j.format as string | undefined, qualite: j.qualite as string | undefined,
      secondesDeCalcul: (j.secondesDeCalcul ?? j.secondes) as string | undefined, images: j.images as number | undefined };
  }))).sort((a, b) => b.n - a.n);
  const rendu = await lireJson<Record<string, unknown>>(s, nom, "rendu.json");
  return {
    ...r,
    etude: etude && { url: etude.url, titre: etude.titre, langue: etude.langue, palette: etude.palette, police: etude.police?.famille, policeSource: etude.policeSource,
      logo: etude.logo, captures: etude.captures ?? null, images: etude.images ?? [], sections: etude.sections ?? [], citations: etude.citations ?? [] },
    projet: await lireJson(s, nom, "projet.json") ?? {},
    storyboard, codes, generes: await lireJson(s, nom, "generes.json") ?? {}, versions,
    reference: fichiers.some((f) => f.chemin === "reference/reference.mp4") ? { video: "reference/reference.mp4", fiche: await lireTexte(s, nom, "reference/reference.md") ?? "" } : null,
    historique: await nombreDeVersions(s, nom), demandes: filDepuis(await lireTexte(s, nom, FICHIER_FIL)), lint: await lireLintProjet(s, nom),
    // Coûts du projet (lot 0.5), comme le studio local : total par devise, dépense d'images (plafond de 0,50 € par film).
    ...coutsDuProjet((await lireCoutsProjet(s, nom)).postes),
    // Plafonds réglés dans la page (localStorage, illisible d'ici) : reçus par la requête.
    plafondImages: plafonds.images === "0" ? null : Number(plafonds.images) || PLAFONDS.images!.max,
    plafondModele: etatPlafond(await lireTexte(s, nom, "projet.json"), await lireCoutsProjet(s, nom), plafonds.modele),
    dateStoryboard: fichiers.find((f) => f.chemin === "storyboard.json")?.modifie ?? 0,
    storyboardMd: await lireTexte(s, nom, "STORYBOARD.md") ?? "",
    rendu: rendu && { ...rendu, secondesDeCalcul: rendu.secondesDeCalcul ?? rendu.secondes },
    videos: fichiers.filter((f) => /^videos\/[^/]+\.mp4$/.test(f.chemin)).map((f) => f.chemin),
    sousTitres: fichiers.filter((f) => f.chemin === "film.srt" || f.chemin === "film.vtt").map((f) => f.chemin),
    // Journal du travail de la page (lot W7) : les dernières lignes, comme travail.log du studio local.
    journal: ((await lireTexte(s, nom, JOURNAL)) ?? "").split("\n").filter(Boolean).slice(-40),
  };
}

function coutsDuProjet(postes: { poste: string; cout: number; devise: string }[]) {
  const coutTotal = postes.reduce((t: Record<string, number>, p) => ({ ...t, [p.devise]: Math.round(((t[p.devise] ?? 0) + p.cout) * 1000) / 1000 }), {});
  return { coutTotal, coutImages: postes.filter((p) => p.poste === "images").reduce((t, p) => t + p.cout, 0) };
}

export class ErreurProjet extends Error { constructor(message: string, readonly statut = 400) { super(message); } }

// Même contrôle que le studio local (src/serveur/api.ts, PUT storyboard) : écriture refusée si le storyboard a changé
// depuis sa lecture, schéma et durées validés, fichiers désignés présents dans le projet.
export async function enregistrerStoryboard(s: Stockage, nom: string, brut: unknown, dateLue?: number): Promise<{ film: Film; ajustements: string[] }> {
  const fichiers = await s.lister(nom);
  if (!fichiers.length) throw new ErreurProjet("film inconnu", 404);
  const actuel = fichiers.find((f) => f.chemin === "storyboard.json");
  if (dateLue && actuel && Math.abs(dateLue - actuel.modifie) > 1) throw new ErreurProjet("le storyboard a changé ailleurs depuis son ouverture (autre onglet) : recharge la page avant d’enregistrer", 409);
  const { film, ajustements } = preparerFilm(brut);
  const presents = new Set(fichiers.map((f) => f.chemin));
  const manquants = [...fichiersDuFilm(film), ...film.scenes.flatMap((sc) => (sc.type === "libre" && sc.fichier ? [sc.fichier] : []))]
    .map((c) => (!cheminDansLeFilm(c) ? `« ${c} » sort du dossier du film` : presents.has(c) ? null : `fichier introuvable : « ${c} »`)).filter((x): x is string => !!x);
  if (manquants.length) throw new ErreurProjet(`storyboard refusé : ${manquants.join(" ; ")}`);
  const propre = sansCodes(film);
  await s.ecrire(nom, "storyboard.json", JSON.stringify(propre, null, 2));
  await s.ecrire(nom, "STORYBOARD.md", storyboardMarkdown(propre, ajustements));
  return { film: propre, ajustements };
}

async function nomLibre(s: Stockage, voulu: string): Promise<string> {
  const pris = new Set(await s.projets());
  let n = voulu.slice(0, 80);
  for (let i = 2; pris.has(n); i++) n = `${voulu.slice(0, 74)}-${i}`;
  return n;
}

export async function dupliquerProjet(s: Stockage, nom: string): Promise<string> {
  if (!(await s.lister(nom)).length) throw new ErreurProjet("film inconnu", 404);
  const copie = await nomLibre(s, `${nom}-copie`.slice(0, 80));
  await copierProjet(s, nom, s, copie, (c) => !/^(travail\.log|rendu\.(debut|log)|couts\.json)$/.test(c));
  // Comme `ms copier` : les dépenses de l'original ne sont pas recomptées, le plafond réglé (projet.json) reste.
  if (await s.lire(nom, "couts.json")) await s.ecrire(copie, "couts.json", JSON.stringify(coutsDeCopie(await lireCoutsProjet(s, nom), nom), null, 2));
  return copie;
}

// Rendu fait dans la page : film.mp4, rendu.json et une version gardée dans rendus/vN (comme le rendu local).
export async function enregistrerRendu(s: Stockage, nom: string, film: Film, video: Blob, fiche: Record<string, unknown>, credits?: string | null): Promise<number> {
  await s.ecrire(nom, "film.mp4", video);
  // CREDITS.txt (musique CC BY, voix gratuite siwis CC BY) : à jour à chaque rendu, absent quand rien n'est à citer.
  if (credits) await s.ecrire(nom, "CREDITS.txt", credits); else await s.supprimer(nom, "CREDITS.txt");
  await s.ecrire(nom, "rendu.json", JSON.stringify({ sortie: "film.mp4", format: film.format, ...fiche }, null, 2));
  const n = Math.max(0, ...(await s.lister(nom)).map((f) => /^rendus\/v(\d+)\//.exec(f.chemin)?.[1]).filter(Boolean).map(Number)) + 1;
  for (const f of ["storyboard.json", "film.mp4", "rendu.json", "vignette.jpg", "film.srt", "film.vtt", "CREDITS.txt"]) {
    const b = await s.lire(nom, f);
    if (b) await s.ecrire(nom, `rendus/v${n}/${f}`, b);
  }
  return n;
}

// Export : tout le projet, sans journaux ni versions archivées (le film rendu y est).
export async function exporterProjet(s: Stockage, nom: string, o: { versions?: boolean } = {}): Promise<Blob> {
  const entrees = [];
  for (const f of await s.lister(nom)) {
    if (/^(travail\.log|rendu\.(debut|log))$/.test(f.chemin) || (!o.versions && f.chemin.startsWith("rendus/")) || f.chemin.startsWith("web/")) continue;
    // Un film exporté puis importé est une copie : compteur à zéro, provenance notée.
    const b = f.chemin === "couts.json" ? new Blob([JSON.stringify(coutsDeCopie(await lireCoutsProjet(s, nom), nom, "export"), null, 2)]) : await s.lire(nom, f.chemin);
    if (b) entrees.push({ chemin: f.chemin, donnees: new Uint8Array(await b.arrayBuffer()) });
  }
  if (!entrees.length) throw new ErreurProjet("film inconnu", 404);
  return ecrireZip(entrees);
}

export const IMPORT_MAX_OCTETS = 2 * 1024 ** 3;

export async function importerProjet(s: Stockage, zip: Blob, voulu: string): Promise<string> {
  const base = voulu.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\.zip$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "projet";
  if (!NOM_PROJET.test(base)) throw new ErreurProjet("nom de projet illisible");
  let entrees;
  try { entrees = sansDossierRacine(await lireZip(zip, { maxOctets: IMPORT_MAX_OCTETS })); } catch (e) { throw new ErreurProjet(`import refusé : ${(e as Error).message}`); }
  if (!entrees.some((e) => e.chemin === "storyboard.json" || e.chemin === "etude.json")) throw new ErreurProjet("ce zip n'est pas un projet Motion Studio (ni storyboard.json ni etude.json)");
  const nom = await nomLibre(s, base);
  for (const e of entrees) await s.ecrire(nom, e.chemin, e.donnees);
  return nom;
}
