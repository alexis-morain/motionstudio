// Rendu d'un dossier de film : storyboard.json validé, MP4 contrôlé, planche d'images au milieu de chaque scène.
import { creditsFilm } from "../film/credits";
import { langueDuFilm } from "../voix/langue-film";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { controlerRendu, type Sonde } from "../controle";
import { FPS, TRANSITION_IMAGES, type Film } from "../film/schema";
import { fichiersSousTitres } from "../film/sous-titres-film";
import { storyboardMarkdown } from "../storyboard/generer";
import { avecCodes, fichiersManquants, preparerFilm } from "./preparer";
import { controlerSon, mesurer, normaliser } from "./son";
import { controlesParScene, imagesDeControle, PREFIXE_LINT } from "../film/mise-en-page";
import { ecrireLint, messagesLint, propsDeRendu, rassemblerLint } from "./lint";
import { renameSync } from "node:fs";
import { dimensionsRendues, echelleQualite, type Qualite } from "./qualite";
import { ErreurBac, rendreMediaAuBac } from "./bac-a-sable";
import { programme } from "../chemins";
import { espaceBrut } from "./brut";
import { ErreurForfait, regleDuRendu, type RegleRendu } from "../forfait/moteur";
import type { ContexteForfait } from "../forfait/decision";

// Forfait du rendu, noté dans rendu.json (lot 1.3).
export const ficheForfait = (r: RegleRendu) => ({ nom: r.forfait, filigrane: r.filigrane, raison: r.raison, ...(r.notes.length ? { notes: r.notes } : {}) });


export function sonder(fichier: string): Sonde | null {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-select_streams", "v:0", "-count_frames",
    "-show_entries", "stream=nb_read_frames,width,height,duration:format=duration", "-of", "json", fichier]);
  if (r.exitCode !== 0) return null;
  const j = JSON.parse(r.stdout.toString());
  const s = j.streams?.[0];
  return s ? { images: Number(s.nb_read_frames), largeur: s.width, hauteur: s.height, octets: statSync(fichier).size,
    dureeConteneur: Number(j.format?.duration), dureeVideo: Number(s.duration) } : null;
}

export function planche(video: string, f: Film, sortie: string) {
  const images = imagesDeControle(f); // aux trois quarts : les textes sont posés, ce sont les images contrôlées
  const sel = images.map((n) => `eq(n\\,${n})`).join("+");
  const colonnes = Math.min(4, images.length);
  const lignes = Math.ceil(images.length / colonnes);
  Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", video, "-vf", `select='${sel}',scale=640:-1,tile=${colonnes}x${lignes}:padding=8:color=white`,
    "-frames:v", "1", "-fps_mode", "vfr", sortie]);
}

// Délai maximal : un assemblage a bloqué une fois 10 min (deux rendus simultanés, cache webpack partagé).
function avecDelai<T>(promesse: Promise<T>, secondes: number, quoi: string): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout>;
  const delai = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error(`${quoi} bloqué depuis ${secondes} s. Un autre rendu tourne peut-être en même temps : relancer seul.`)), secondes * 1000);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuteur));
}

// Vignette de la galerie : une image, au milieu de la première scène qui montre le produit (sinon la deuxième scène).
export function vignette(video: string, f: Film, sortie: string) {
  const debuts: number[] = [];
  let t = 0;
  for (const sc of f.scenes) { debuts.push(t); t += Math.round(sc.duree * FPS) - TRANSITION_IMAGES; }
  const montre = ["site", "appareils", "image", "mobile", "video", "sections"];
  const trouve = f.scenes.findIndex((sc) => montre.includes(sc.type));
  const i = trouve >= 0 ? trouve : Math.min(1, f.scenes.length - 1);
  const image = debuts[i] + Math.round(f.scenes[i].duree * FPS * 0.6);
  Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", video, "-vf", `select='eq(n\\,${image})',scale=720:-2`, "-frames:v", "1", "-q:v", "4", sortie]);
}

export { sousTitresDuFilm } from "../film/sous-titres-film";

export function ecrireSousTitres(f: Film, dossier: string) {
  const s = fichiersSousTitres(f);
  if (!s) return;
  writeFileSync(join(dossier, "film.srt"), s.srt);
  writeFileSync(join(dossier, "film.vtt"), s.vtt);
}

export async function rendreFilm(dossier: string, options: { qualite?: Qualite; forfait?: ContexteForfait } = {}): Promise<boolean> {
  const demandee = options.qualite ?? "1080p";
  // Voix off : synthèse des textes nouveaux ou modifiés (les autres sont en cache), durées reportées.
  const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
  if (brut.scenes?.some((s: { voix?: { texte?: string } }) => s.voix?.texte)) {
    const { voixDuFilm } = await import("../voix/voix");
    const { synthetisees } = await voixDuFilm(dossier);
    if (synthetisees) console.log(`  voix : ${synthetisees} synthétisée(s)`);
  }
  const { film: props, ajustements } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const manquants = fichiersManquants(props, dossier);
  if (manquants.length) throw new Error(`rendu impossible : ${manquants.join(" ; ")}`);
  if (ajustements.length) {
    // Storyboard édité à la main : on garde les durées de lecture, et on le dit.
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(props, null, 2));
    writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(props, ajustements));
    for (const a of ajustements) console.log(`  ${a}`);
  }
  // Forfait (lot 1.3) : filigrane du gratuit, qualité ramenée, format, durée refusés hors forfait. Mode local : rien.
  let regle: RegleRendu;
  try { regle = await regleDuRendu(props, demandee, { contexte: options.forfait }); } catch (e) {
    if (!(e instanceof ErreurForfait)) throw e;
    writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, format: props.format, qualite: demandee, problemes: e.refus, miseEnPage: [] }, null, 2));
    console.log(`ÉCHEC : ${e.message}`);
    return false;
  }
  const qualite = regle.qualite;
  for (const n of regle.notes) console.log(`  ${n}`);
  if (regle.filigrane) console.log(`  filigrane : ${regle.raison}`);
  const debut = performance.now();
  // Page du bundle durcie (CSP), Chrome derrière le garde, délai par image : le bac à sable du lot 0.4.
  // Assemblage partagé dans ce processus et supprimé ensuite, aussi après un échec (src/rendu/assemblage.ts).
  const { avecAssemblage } = await import("./assemblage");
  // renderMedia passe au film les props résolues ici (sonde de mise en page, anti-tremblement).
  // Le code des scènes libres voyage dans les props (lu dans libres/), compilé dans la page de rendu.
  const inputProps = { ...propsDeRendu(avecCodes(props, dossier)), filigrane: regle.filigrane };
  const sortie = join(dossier, "film.mp4");
  // Forfait gratuit (cinquième retour du checker) : le film sans filigrane s'écrit hors du dossier du film
  // (src/rendu/brut.ts) ; film.mp4 n'apparaît qu'après incrustation et contrôle. Brut supprimé sur tout échec.
  const espace = regle.filigrane ? espaceBrut() : null;
  const cible = espace ? espace.chemin("film.mp4") : sortie;
  let palier = -1;
  // La sonde de mise en page tourne pendant le rendu (aux trois quarts de chaque scène) : simple avertissement ici.
  const journalLint: string[] = [];
  let rendu: Awaited<ReturnType<typeof rendreMediaAuBac>>;
  try {
    try {
      rendu = await avecAssemblage(dossier, (serveUrl) => avecDelai(rendreMediaAuBac({
        serveUrl, inputProps, film: props,
        // Accélération graphique (MS_GL) reprise par le bac à sable : la 3D coûte dix fois plus en rendu logiciel.
        options: () => ({
          codec: "h264", crf: 18, outputLocation: cible, scale: echelleQualite(qualite),
          onBrowserLog: (log) => { if (log.text.includes(PREFIXE_LINT)) journalLint.push(log.text); },
          onProgress: ({ progress }) => {
            const p = Math.floor(progress * 4);
            if (p > palier) { palier = p; console.log(`  rendu ${p * 25} %`); }
          },
        }),
      }), Math.max(300, props.scenes.reduce((t, s) => t + s.duree, 0) * 10), "rendu"));
    } catch (e) {
      if (!(e instanceof ErreurBac)) throw e;
      // Arrêté par le bac à sable (scène libre en erreur, image sans fin) : échec rapporté, pas de film.
      const problemes = [e.message, ...e.raisons.map((r) => `scène libre : ${r}`)];
      writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, format: props.format, qualite, problemes, miseEnPage: [] }, null, 2));
      console.log(`ÉCHEC : ${problemes.join(" ; ")}`);
      return false;
    }
    // Forfait gratuit (lot 1.3) : filigrane incrusté sur la vidéo finie (image de la composition « filigrane », sans
    // scène, en Figtree embarquée), contrôlé, puis seulement livré sous film.mp4. Contrôle manqué : rien n'est livré.
    if (espace) {
      const { poserEtControler } = await import("./filigrane");
      let defaut: string | null;
      try {
        defaut = await avecAssemblage(dossier, (serveUrl) => poserEtControler(serveUrl, props.da, props.format, qualite, cible, espace.chemin("filigrane.png")));
      } catch (e) { defaut = `filigrane impossible : ${String((e as Error).message).slice(0, 300)}`; }
      if (defaut) {
        writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, format: props.format, qualite, problemes: [defaut], miseEnPage: [], forfait: ficheForfait(regle) }, null, 2));
        console.log(`ÉCHEC : ${defaut}`);
        return false;
      }
      espace.livrer(cible, sortie);
      console.log("  filigrane incrusté et contrôlé");
    }
  } finally {
    espace?.nettoyer();
  }
  const { composition, erreurs: erreursLibres } = rendu;
  const lint = rassemblerLint(journalLint, controlesParScene(props));
  ecrireLint(dossier, props, lint);
  const miseEnPage = messagesLint(lint);
  for (const m of miseEnPage) console.log(`  attention, ${m}`);
  const problemes = controlerRendu(sonder(sortie), { images: composition.durationInFrames, ...dimensionsRendues(props.format, qualite) });
  // Scène libre en erreur ou arrêtée par le bac à sable : le film n'est pas bon, on le dit.
  problemes.push(...erreursLibres.map((e) => `scène libre : ${e}`));
  // Bruitages (lot 2.5) : mixés sous la voix et la musique, avant la mise au niveau. MS_SFX=0 les coupe.
  if (props.bruitages && process.env.MS_SFX !== "0") {
    const { lireBruitages } = await import("../bruitages");
    const { reperesBruitages } = await import("../film/reperes-sfx");
    const { mixerBruitages } = await import("./sfx");
    const catalogue = lireBruitages();
    const duree = (n: string) => Object.values(catalogue).find((b) => b.nature === n)?.duree;
    const reperes = reperesBruitages(props, FPS, { durees: { whoosh: duree("whoosh"), montee: duree("montee") } });
    const temp = join(dossier, "film.sfx.mp4");
    try {
      mixerBruitages(sortie, reperes, catalogue, temp, FPS);
      renameSync(temp, sortie);
      console.log(`  bruitages : ${reperes.length} sons`);
    } catch (e) {
      // Banque absente ou son illisible : le film sort sans bruitages, on le dit.
      console.log(`  attention, bruitages impossibles (bun scripts/bruitages.ts remplit la banque) : ${String((e as Error).message).slice(0, 200)}`);
    }
  }
  let son = null;
  const avecSon = !!props.musique || props.scenes.some((s) => s.voix?.fichier) || (props.bruitages && process.env.MS_SFX !== "0");
  if (avecSon) {
    // Mix (musique et voix) mis à -15 LUFS, crête -2 dBTP, puis contrôlé ; le crédit de la musique part dans CREDITS.txt.
    const temp = join(dossier, "film.son.mp4");
    if (normaliser(sortie, temp)) renameSync(temp, sortie);
    else problemes.push("mise au niveau du son impossible");
    son = mesurer(sortie);
    problemes.push(...(son ? controlerSon(son) : ["son illisible"]));
    // CREDITS.txt : crédit de la musique (CC BY) et de la voix gratuite française (siwis, CC BY, lot 0.6).
    const credits = creditsFilm({ musique: props.musique, voixOff: props.voixOff, langue: langueDuFilm(dossier) });
    if (credits) writeFileSync(join(dossier, "CREDITS.txt"), credits);
  }
  if (props.sousTitres) ecrireSousTitres(props, dossier);
  planche(sortie, props, join(dossier, "planche.png"));
  vignette(sortie, props, join(dossier, "vignette.jpg"));
  const secondesDeCalcul = ((performance.now() - debut) / 1000).toFixed(1);
  writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie, format: props.format, qualite, secondesDeCalcul, images: composition.durationInFrames, son, credit: props.musique?.credit ?? null, problemes, miseEnPage, forfait: ficheForfait(regle) }, null, 2));
  console.log(problemes.length ? `ÉCHEC : ${problemes.join(" ; ")}` : `film : ${sortie} (${(composition.durationInFrames / FPS).toFixed(1)} s, rendu en ${secondesDeCalcul} s)`);
  // Version du rendu (lot 5.5) : storyboard figé et MP4 gardés dans rendus/vN/.
  if (!problemes.length) console.log(`  version v${(await import("./versions")).archiverRendu(dossier)}`);
  return problemes.length === 0;
}
