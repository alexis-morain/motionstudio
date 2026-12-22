// Musique originale d'un film : Lyria via treg. Lyria 3 Clip (30 s fixes) pour un film de 30 s au plus, Lyria 3.5
// (environ 3 min) au-delà ; le morceau est coupé à la durée du film avec un fondu de sortie. Cache dans musique/ du film :
// le morceau brut est gardé par empreinte (durée arrondie, humeur, prompt), seule la coupe est refaite si la durée bouge un peu.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ajouterPoste, ecrireCouts, lireCouts, verifierPlafond } from "../couts";
import { dureeFilmImages, FPS, type Film } from "../film/schema";
import { fournisseurMusiqueParDefaut, MODELES_LYRIA, type FournisseurMusique, type IdModele } from "./fournisseur";
import { programme } from "../chemins";
import { modePublic } from "../forfait/cle";
import { cleDuJour } from "../fournisseurs/client-service";

export const CREDIT_LYRIA = "Musique générée par Lyria (Google), via treg";
import { CREDIT_LYRIA_SERVICE, FONDU_SORTIE, promptMusique } from "./musique-commun";
export { CREDIT_LYRIA_SERVICE, FONDU_SORTIE, promptMusique } from "./musique-commun";

export type DemandeFilm = { humeur: string; prompt?: string };
export type MusiqueFilm = { chemin: string; credit: string; fournisseur: string; sections: number[] };

export function choisirModele(dureeS: number): { id: IdModele; cout: number } {
  const id: IdModele = dureeS <= MODELES_LYRIA.clip.dureeMax ? "clip" : "3.5";
  return { id, cout: MODELES_LYRIA[id].cout };
}

export function empreinteMusique(dureeS: number, humeur: string, prompt: string): string {
  return createHash("sha1").update(`${Math.round(dureeS)}|${humeur.trim().toLowerCase()}|${prompt.trim()}`).digest("hex").slice(0, 12);
}

function dureeAudio(fichier: string): number {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", fichier]);
  const d = Number(r.stdout.toString().trim());
  if (!Number.isFinite(d) || d <= 0) throw new Error(`durée illisible : ${fichier}`);
  return d;
}

/** Coupe à `duree` s avec fondu de sortie ; si le morceau est plus court que le film, le fondu s'arrête à sa fin. */
export function couper(brut: string, sortie: string, duree: number): void {
  const fin = Math.min(duree, dureeAudio(brut));
  const fondu = Math.min(FONDU_SORTIE, fin);
  const r = Bun.spawnSync([
    programme("ffmpeg"), "-v", "error", "-y", "-i", brut, "-t", fin.toFixed(3),
    "-af", `afade=t=out:st=${(fin - fondu).toFixed(3)}:d=${fondu.toFixed(3)}`,
    "-c:a", "libmp3lame", "-b:a", "192k", sortie,
  ]);
  if (r.exitCode !== 0) throw new Error(`ffmpeg n'a pas coupé la musique : ${r.stderr.toString().slice(0, 300)}`);
}

export async function musiqueDuFilm(
  dossier: string,
  demande: DemandeFilm,
  deps: { fournisseur?: FournisseurMusique } = {},
): Promise<MusiqueFilm> {
  const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")) as { scenes: Film["scenes"] };
  const images = dureeFilmImages({ scenes: brut.scenes } as Film);
  const dureeS = images / FPS;
  const modele = choisirModele(dureeS);
  const prompt = demande.prompt?.trim() || promptMusique({ humeur: demande.humeur, dureeS, nbScenes: brut.scenes.length });
  const emp = empreinteMusique(dureeS, demande.humeur, prompt);

  const rep = join(dossier, "musique");
  mkdirSync(rep, { recursive: true });
  const fichierBrut = join(rep, `${emp}.brut.mp3`);
  const final = `musique/${emp}-${images}.mp3`;
  const sections = join(rep, `${emp}.sections.json`);
  let fournisseur = `lyria-${modele.id}`;
  let marques: number[] = existsSync(sections) ? JSON.parse(readFileSync(sections, "utf8")) : [];

  if (!existsSync(fichierBrut)) {
    let couts = lireCouts(dossier);
    verifierPlafond(couts, "musique", modele.cout); // refus avant l'appel
    const f = deps.fournisseur ?? fournisseurMusiqueParDefaut(modele.id);
    const g = await f.generer({ duree: dureeS, humeur: demande.humeur, prompt, sortie: fichierBrut, plafondAppel: modele.cout, idempotence: cleDuJour(`musique-${emp}-${Math.round(dureeS)}`) });
    if (g.fichier !== fichierBrut) copyFileSync(g.fichier, fichierBrut);
    couts = ajouterPoste(lireCouts(dossier), { quoi: `musique ${Math.round(dureeS)} s, ${demande.humeur}`, poste: "musique", fournisseur: g.fournisseur, cout: g.cout, devise: "USD" });
    ecrireCouts(dossier, couts);
    fournisseur = g.fournisseur;
    marques = g.sections ?? [];
    await Bun.write(sections, JSON.stringify(marques));
  }
  if (!existsSync(join(dossier, final))) couper(fichierBrut, join(dossier, final), dureeS);
  // Version publique : Lyria par le service (jamais treg) ; morceau en cache : le mode du moteur le dit.
  const parService = fournisseur.startsWith("service:") || (fournisseur.startsWith("lyria-") && modePublic());
  return { chemin: final, credit: parService ? CREDIT_LYRIA_SERVICE : CREDIT_LYRIA, fournisseur, sections: marques };
}
