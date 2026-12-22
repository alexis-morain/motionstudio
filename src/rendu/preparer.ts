import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { Film } from "../film/schema";

// Validation et durées de lecture : pures, partagées avec le rendu dans la page (src/film/preparation.ts).
export { preparerFilm } from "../film/preparation";

// Fichiers désignés par un film (captures, images, vidéos, logo, polices, musique, voix déjà synthétisées) :
// chacun doit exister et rester dans le dossier du film. Rend la liste des problèmes, en clair.
// `libresAEcrire` : une scène libre sans code est permise (studio : elle sera écrite ensuite), pas au rendu.
export function fichiersManquants(f: Film, dossier: string, options: { libresAEcrire?: boolean } = {}): string[] {
  const chemins = new Set<string>();
  const problemesLibres: string[] = [];
  if (f.da.logo) chemins.add(f.da.logo);
  for (const p of f.da.police?.fichiers ?? []) chemins.add(p.chemin);
  if (f.musique) chemins.add(f.musique.chemin);
  for (const s of f.scenes) {
    if (s.voix?.fichier) chemins.add(s.voix.fichier);
    if (s.type === "site" || s.type === "mobile") chemins.add(s.capture);
    if (s.type === "appareils") { chemins.add(s.desktop); chemins.add(s.mobile); }
    if (s.type === "image") chemins.add(s.image);
    if (s.type === "video") chemins.add(s.fichier);
    if (s.type === "sections") for (const c of s.cartes) chemins.add(c.image);
    if (s.type === "facecam") { chemins.add(s.fichier); if (s.insert) chemins.add(s.insert); }
    if (s.type === "libre") {
      if (s.fichier) chemins.add(s.fichier);
      else if (!options.libresAEcrire) problemesLibres.push(`scène libre « ${s.intention.slice(0, 40)}… » sans code : lancer ms libre`);
    }
  }
  const base = resolve(dossier);
  const problemes: string[] = [...problemesLibres];
  for (const c of chemins) {
    const absolu = resolve(base, c);
    if (!absolu.startsWith(base + sep)) problemes.push(`« ${c} » sort du dossier du film`);
    else if (!existsSync(absolu)) problemes.push(`fichier introuvable : « ${c} »`);
  }
  return problemes;
}

// Code des scènes libres lu dans leur fichier et posé sur la scène (`code`), pour le rendu et l'aperçu : un seul
// assemblage sert tous les films, le code voyage dans les props. Jamais écrit dans storyboard.json.
// Les clics d'un enregistrement (videos/<nom>.clics.json, lot 4.1) sont posés de la même façon sur la scène vidéo.
export function avecCodes(f: Film, dossier: string): Film {
  const base = resolve(dossier);
  const clicsDe = (fichier: string) => {
    const j = resolve(base, fichier.replace(/\.mp4$/, ".clics.json"));
    if (!j.startsWith(base + sep) || !existsSync(j)) return undefined;
    try { const c = JSON.parse(readFileSync(j, "utf8")); return Array.isArray(c.clics) && c.clics.length ? c : undefined; } catch { return undefined; }
  };
  if (!f.scenes.some((s) => (s.type === "libre" && s.fichier && !s.code) || (s.type === "video" && !s.clics))) return f;
  return {
    ...f,
    scenes: f.scenes.map((s) => {
      if (s.type === "video" && !s.clics) { const c = clicsDe(s.fichier); return c ? { ...s, clics: c } : s; }
      if (s.type !== "libre" || !s.fichier || s.code) return s;
      const absolu = resolve(base, s.fichier);
      if (!absolu.startsWith(base + sep) || !existsSync(absolu)) return s;
      return { ...s, code: readFileSync(absolu, "utf8") };
    }),
  };
}

// Storyboard tel qu'on l'écrit sur disque : pur, dans src/film/preparation.ts.
export { sansCodes } from "../film/preparation";
