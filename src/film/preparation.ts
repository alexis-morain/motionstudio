// Préparation d'un film pour le rendu, sans disque (lots W2 et W3) : storyboard validé et durées de lecture appliquées
// (preparerFilm, partagé avec le rendu serveur), code des scènes libres et clics des enregistrements posés dans les
// props, liste des fichiers à charger, pistes de bruitages. Les fichiers du film sont lus par un `LecteurFilm` :
// disque (CLI), OPFS (studio web) ou HTTP. Pur : sert le navigateur comme Bun.
import { z } from "zod";
import { ajusterDurees } from "../storyboard/controles";
import { pistesBruitages, reperesBruitages } from "./reperes-sfx";
import { film as schemaFilm, FPS, type Film } from "./schema";
import type { PisteBruitage } from "./moteur";

// Valide un storyboard (souvent édité à la main) et lui applique les durées de lecture,
// pour que le rendu tienne les mêmes garanties que le chemin --auto.
export function preparerFilm(brut: unknown): { film: Film; ajustements: string[] } {
  const r = schemaFilm.safeParse(brut);
  if (!r.success) throw new Error(`storyboard.json invalide :\n${z.prettifyError(r.error)}`);
  const { film: ajuste, ajustements } = ajusterDurees(r.data);
  const v = schemaFilm.safeParse(ajuste);
  if (!v.success) throw new Error(`storyboard.json : trop de texte pour la durée permise :\n${z.prettifyError(v.error)}`);
  return { film: v.data, ajustements };
}

// Storyboard tel qu'on l'écrit sur disque : sans le code des scènes libres.
export const sansCodes = (f: Film): Film => ({ ...f, scenes: f.scenes.map((s) => (s.type === "libre" && s.code !== undefined ? (({ code: _, ...r }) => r)(s) as typeof s
  : s.type === "video" && s.clics ? (({ clics: _, ...r }) => r)(s) as typeof s : s)) });

export type LecteurFilm = { texte: (chemin: string) => Promise<string | null> };
export type CatalogueBruitages = Record<string, { fichier: string; nature: string; duree: number }>;
export type PreparationRendu = { film: Film; ajustements: string[]; fichiers: string[]; pistes: PisteBruitage[] };

// Médias lus par le rendu (polices, logo, musique, voix, captures, images, vidéos), sans doublon. Le code des scènes
// libres n'y est pas : il voyage dans les props.
export function fichiersDuFilm(f: Film): string[] {
  const c = new Set<string>();
  if (f.da.logo) c.add(f.da.logo);
  for (const p of f.da.police?.fichiers ?? []) c.add(p.chemin);
  if (f.musique) c.add(f.musique.chemin);
  for (const s of f.scenes) {
    if (s.voix?.fichier) c.add(s.voix.fichier);
    if (s.type === "site" || s.type === "mobile") c.add(s.capture);
    if (s.type === "appareils") { c.add(s.desktop); c.add(s.mobile); }
    if (s.type === "image") c.add(s.image);
    if (s.type === "video") c.add(s.fichier);
    if (s.type === "sections") for (const k of s.cartes) c.add(k.image);
    if (s.type === "facecam") { c.add(s.fichier); if (s.insert) c.add(s.insert); }
  }
  return [...c];
}

// Le film a-t-il du son ? Sinon, pas de piste audio, comme le rendu serveur (les scènes vidéo sont muettes).
export const filmAvecSon = (f: Film, pistes: PisteBruitage[]) =>
  !!f.musique || pistes.length > 0 || f.scenes.some((s) => !!s.voix?.fichier || s.type === "facecam");

// Chemin relatif qui reste dans le dossier du film (ni « .. », ni racine, ni adresse).
export const cheminDansLeFilm = (c: string) => !!c && !c.startsWith("/") && !c.includes("\\") && !/^[a-z][a-z0-9+.-]*:/i.test(c) && !c.split("/").some((p) => p === ".." || p === "");

export async function preparerRenduWeb(lire: LecteurFilm, catalogue: CatalogueBruitages | null): Promise<PreparationRendu> {
  const brut = await lire.texte("storyboard.json");
  if (brut === null) throw new Error("storyboard.json introuvable");
  const { film: prepare, ajustements } = preparerFilm(JSON.parse(brut));
  const sortants = [...fichiersDuFilm(prepare), ...prepare.scenes.flatMap((s) => (s.type === "libre" && s.fichier ? [s.fichier] : []))].filter((c) => !cheminDansLeFilm(c));
  if (sortants.length) throw new Error(sortants.map((c) => `« ${c} » sort du dossier du film`).join(" ; "));
  const scenes = await Promise.all(prepare.scenes.map(async (s) => {
    if (s.type === "libre" && s.fichier && !s.code) {
      const code = await lire.texte(s.fichier);
      if (code === null) throw new Error(`code de scène libre introuvable : « ${s.fichier} »`);
      return { ...s, code };
    }
    if (s.type === "video" && !s.clics) {
      const t = await lire.texte(s.fichier.replace(/\.mp4$/, ".clics.json"));
      if (t === null) return s;
      try { const c = JSON.parse(t); return Array.isArray(c.clics) && c.clics.length ? { ...s, clics: c } : s; } catch { return s; }
    }
    return s;
  }));
  const film = { ...prepare, scenes } as Film;
  let pistes: PisteBruitage[] = [];
  if (film.bruitages && catalogue) {
    const duree = (n: string) => Object.values(catalogue).find((b) => b.nature === n)?.duree;
    pistes = pistesBruitages(reperesBruitages(film, FPS, { durees: { whoosh: duree("whoosh"), montee: duree("montee") } }), catalogue);
  }
  return { film, ajustements, fichiers: fichiersDuFilm(film), pistes };
}
