// Musique générée posée dans un film (lot 2.6) : la voix d'abord (elle fixe les durées), puis la musique (Lyria via
// treg, plafond par film), puis les coupes recalées sur ses temps forts, et le storyboard qui la désigne.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FPS, TRANSITION_IMAGES, type Film } from "../film/schema";
import type { FournisseurMusique } from "./fournisseur";
import { musiqueDuFilm } from "./generer";
import { caler, fusionnerTempsForts, tempsFortsDuFichier } from "./temps-forts";

export { bornesCalage } from "./musique-commun";
import { bornesCalage } from "./musique-commun";

export async function poserMusiqueGeneree(dossier: string, demande: { humeur: string; prompt?: string }, deps: { fournisseur?: FournisseurMusique } = {}) {
  const lire = () => JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")) as Film;
  const f = lire();
  if (f.scenes.some((s) => s.voix?.texte && !s.voix.fichier)) {
    const { voixDuFilm } = await import("../voix/voix");
    await voixDuFilm(dossier);
  }
  const m1 = await musiqueDuFilm(dossier, demande, deps);
  const avant = lire();
  const tf = fusionnerTempsForts(await tempsFortsDuFichier(join(dossier, m1.chemin)), m1.sections);
  const durees = caler(avant.scenes.map((s) => s.duree), tf, avant.scenes.map(bornesCalage), FPS, TRANSITION_IMAGES);
  const calees = durees.filter((d, i) => Math.abs(d - avant.scenes[i].duree) > 1e-6).length;
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ ...avant, scenes: avant.scenes.map((s, i) => ({ ...s, duree: durees[i] })) }, null, 2));
  // Même durée totale : la musique coupée reste valable (aucun nouvel appel, cache par empreinte).
  const m = await musiqueDuFilm(dossier, demande, deps);
  const sb = lire();
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ ...sb, musique: { chemin: m.chemin, credit: m.credit } }, null, 2));
  return { chemin: m.chemin, credit: m.credit, calees };
}
