// Exports en plus (lot 5.2) : une scène seule (MP4, ou WebM transparent), le calque de sous-titres seul (WebM
// transparent, à poser sur une autre vidéo), et le film dans les quatre formats. Tout sort dans exports/ du film.
// Un seul rendu à la fois sur la machine : les exports se suivent.
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { espaceBrut } from "./brut";
import { controlerRendu } from "../controle";
import { dimensions, FPS, TRANSITION_IMAGES, type Film, type Format } from "../film/schema";
import { aDesSousTitres } from "../film/sous-titres-texte";
import { avecCodes, fichiersManquants, preparerFilm } from "./preparer";
import { propsDeRendu } from "./lint";
import { sonder } from "./rendre";
import { dimensionsRendues, echelleQualite } from "./qualite";

export const FORMATS: Format[] = ["16:9", "4:5", "1:1", "9:16"];
const nomFormat = (f: Format) => f.replace(":", "x");

// Images d'une scène dans le film : de son début à la fin de sa transition de sortie exclue.
export function imagesDeScene(f: Pick<Film, "scenes">, index: number, fps = FPS): [number, number] {
  let debut = 0;
  for (let i = 0; i < index; i++) debut += Math.round(f.scenes[i].duree * fps) - TRANSITION_IMAGES;
  const n = Math.round(f.scenes[index].duree * fps);
  const fin = index === f.scenes.length - 1 ? n : n - TRANSITION_IMAGES;
  return [debut, debut + fin - 1];
}

/**
 * Fin d'un export (retour du checker) : en public, le filigrane est incrusté et contrôlé TOUJOURS, scène libre en
 * erreur ou non ; sur tout échec (problème, exception), le fichier de sortie est supprimé : rien n'est livré.
 */
export async function finaliserExport(sortie: string, o: { filigrane: boolean; problemes: string[]; poser: () => Promise<string | null>; controler: () => string[] }): Promise<string[]> {
  let problemes = [...o.problemes];
  let livre = false;
  try {
    if (o.filigrane) {
      const defaut = await o.poser().catch((e) => `filigrane impossible : ${String((e as Error)?.message ?? e).slice(0, 300)}`);
      if (defaut) problemes.push(defaut);
    }
    if (!problemes.length) problemes = o.controler();
    livre = problemes.length === 0;
    return problemes;
  } finally {
    if (!livre && existsSync(sortie)) unlinkSync(sortie);
  }
}

async function rendreVers(dossier: string, f: Film, sortie: string, options: { webm?: boolean; frameRange?: [number, number]; props?: Record<string, unknown> }) {
  const { rendreMediaAuBac } = await import("./bac-a-sable");
  const { avecAssemblage } = await import("./assemblage");
  // Forfait (lot 1.3) : un export livre un fichier, il porte le filigrane du gratuit comme le film ; format et durée
  // refusés hors forfait (ErreurForfait), qualité ramenée à celle du forfait.
  const { regleDuRendu } = await import("../forfait/moteur");
  const regle = await regleDuRendu(f, "1080p");
  // Forfait gratuit : l'export brut s'écrit hors du dossier du film, livré sous son nom après incrustation et contrôle.
  const brut = regle.filigrane ? espaceBrut() : null;
  const cible = brut ? brut.chemin(basename(sortie)) : sortie;
  try {
    // Bac à sable du lot 0.4 : page durcie, Chrome sans réseau, délai par image ; assemblage supprimé ensuite.
    const inputProps = { ...propsDeRendu(avecCodes(f, dossier)), lint: false, ...options.props };
    const { composition, erreurs } = await avecAssemblage(dossier, (serveUrl) => rendreMediaAuBac({
      serveUrl, inputProps, film: f,
      options: () => ({
        outputLocation: cible, frameRange: options.frameRange, muted: !!options.webm, scale: echelleQualite(regle.qualite),
        ...(options.webm ? { codec: "vp9" as const, imageFormat: "png" as const, pixelFormat: "yuva420p" as const } : { codec: "h264" as const, crf: 18 }),
      }),
    }));
    const attendu = options.frameRange ? options.frameRange[1] - options.frameRange[0] + 1 : composition.durationInFrames;
    const { poserEtControler } = await import("./filigrane");
    const problemes = await finaliserExport(cible, {
      filigrane: regle.filigrane, problemes: erreurs.map((e) => `scène libre : ${e}`),
      poser: () => avecAssemblage(dossier, (serveUrl) => poserEtControler(serveUrl, f.da, f.format, regle.qualite, cible, brut!.chemin("filigrane.png"))),
      controler: () => (options.webm ? [] : controlerRendu(sonder(cible), { images: attendu, ...dimensionsRendues(f.format, regle.qualite) })),
    });
    if (!problemes.length && brut) brut.livrer(cible, sortie);
    return problemes;
  } catch (e) {
    // Rendu arrêté (bac à sable, panne) : un fichier partiel n'est jamais laissé.
    if (existsSync(cible)) unlinkSync(cible);
    throw e;
  } finally {
    brut?.nettoyer();
  }
}

function lire(dossier: string): Film {
  const { film } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const manquants = fichiersManquants(film, dossier);
  if (manquants.length) throw new Error(`export impossible : ${manquants.join(" ; ")}`);
  return film;
}

// Une scène seule (n à partir de 1), sans les autres ; transparente en WebM (fond, trame et disque retirés).
export async function exporterScene(dossier: string, n: number, options: { webm?: boolean } = {}): Promise<string> {
  const f = lire(dossier);
  if (n < 1 || n > f.scenes.length) throw new Error(`scène ${n} hors du film (1 à ${f.scenes.length})`);
  mkdirSync(join(dossier, "exports"), { recursive: true });
  const sortie = join(dossier, "exports", `scene-${n}${options.webm ? ".webm" : ".mp4"}`);
  const problemes = await rendreVers(dossier, f, sortie, { webm: options.webm, frameRange: imagesDeScene(f, n - 1), props: options.webm ? { transparent: true } : {} });
  if (problemes.length) throw new Error(`export de la scène ${n} : ${problemes.join(" ; ")}`);
  return sortie;
}

// Le calque de sous-titres seul, en WebM transparent : il se pose sur le film (ou une autre version) au montage.
export async function exporterCalqueSousTitres(dossier: string): Promise<string> {
  const f = lire(dossier);
  if (!aDesSousTitres(f)) throw new Error("pas de sous-titres : synthétiser les voix ou poser une prise face caméra d'abord");
  mkdirSync(join(dossier, "exports"), { recursive: true });
  const sortie = join(dossier, "exports", "sous-titres.webm");
  await rendreVers(dossier, { ...f, sousTitres: true }, sortie, { webm: true, props: { calque: "sous-titres" } });
  return sortie;
}

// Les quatre formats, l'un après l'autre (rendu complet chacun : son, contrôles, planche), copiés dans exports/.
export async function exporterTousFormats(dossier: string, rendre: (dossier: string) => Promise<boolean>): Promise<string[]> {
  const { writeFileSync } = await import("node:fs");
  const p = join(dossier, "storyboard.json");
  const formatOrigine = JSON.parse(readFileSync(p, "utf8")).format ?? "16:9";
  const sorties: string[] = [];
  mkdirSync(join(dossier, "exports"), { recursive: true });
  try {
    for (const format of FORMATS) {
      writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), format }, null, 2));
      console.log(`format ${format} (${dimensions(format).largeur}×${dimensions(format).hauteur})`);
      if (!(await rendre(dossier))) throw new Error(`rendu ${format} en échec (voir rendu.json)`);
      const sortie = join(dossier, "exports", `film-${nomFormat(format)}.mp4`);
      copyFileSync(join(dossier, "film.mp4"), sortie);
      sorties.push(sortie);
    }
  } finally {
    // Le storyboard reprend son format ; le reste (voix synthétisées, durées ajustées) est gardé.
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), format: formatOrigine }, null, 2));
  }
  return sorties;
}
