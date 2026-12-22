// Contrôle de mise en page d'un film sans le rendre : une image fixe par scène (aux trois quarts), mesurée par la
// sonde (src/film/lint.tsx), dont les lignes « MS_LINT: » sont récupérées dans la console du navigateur.
// Bloquant pendant la génération (storyboard, scène libre), simple avertissement au rendu final (décision 3).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { controlesParScene, PREFIXE_LINT } from "../film/mise-en-page";
import type { Film } from "../film/schema";
import { rassemblerLint, type LintScene } from "../film/lint-commun";
// Rassemblement et messages : partie pure, partagée avec le studio web.
export { messagesLint, rassemblerLint, type LintScene } from "../film/lint-commun";


// Props passées au film par le rendu et le contrôle : la sonde de mise en page, et l'anti-tremblement
// (MS_FLUIDE=0 le coupe, pour comparer). Le contrôle mesure donc exactement ce que le rendu dessine.
export const propsDeRendu = (f: Film) => ({ ...f, lint: true, fluide: process.env.MS_FLUIDE !== "0" });

// Contrôle du storyboard d'un dossier (dans son format, ou un autre pour essai) ; résultat gardé dans lint.json
// quand le format est celui du film, pour le studio.
export async function controlerDossier(dossier: string, format?: Film["format"]): Promise<LintScene[]> {
  const { preparerFilm } = await import("./preparer");
  const { film } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const r = await lintFilm(dossier, format ? { ...film, format } : film);
  if (!format || format === film.format) ecrireLint(dossier, film, r);
  return r;
}

// Empreinte du film contrôlé : le studio sait si lint.json vaut encore pour le storyboard du moment.
export const empreinteFilm = (f: Film) => Bun.hash(JSON.stringify(f)).toString(36);

export function ecrireLint(dossier: string, f: Film, scenes: LintScene[]) {
  writeFileSync(join(dossier, "lint.json"), JSON.stringify({ date: new Date().toISOString(), format: f.format, empreinte: empreinteFilm(f), scenes }, null, 2));
}

// Port libre pour le serveur d'une image, jamais deux fois le même dans le processus. renderStill monte un serveur par
// image et le ferme sans attendre ; si l'image suivante reprend le même port, Chrome (partagé entre les images)
// réutilise sa connexion keep-alive vers l'ancien serveur, dont les téléchargements sont déjà annulés : la vidéo
// d'une scène part en « cancelled » (plantage onAbort de @remotion/renderer, vu sur une scène vidéo, 2 fois sur 23 ;
// plus aucun en 60 passages avec un port neuf par image).
const portsDonnes = new Set<number>();
const SONDES_MAX = 100;
const PORTS_RETENUS = 2000; // au-delà, les plus anciens sont oubliés : leurs serveurs sont fermés depuis longtemps
async function sonderPort(): Promise<number> {
  const { createServer } = await import("node:net");
  return new Promise<number>((ok, ko) => {
    const s = createServer();
    s.once("error", ko);
    // Sans hôte : toutes les interfaces (IPv4 et IPv6), comme les hôtes que Remotion teste.
    s.listen(0, () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); });
  });
}
export async function portLibre(sonde: () => Promise<number> = sonderPort): Promise<number> {
  for (let i = 0; i < SONDES_MAX; i++) {
    const port = await sonde();
    if (portsDonnes.has(port)) continue;
    portsDonnes.add(port);
    if (portsDonnes.size > PORTS_RETENUS) portsDonnes.delete(portsDonnes.values().next().value!);
    return port;
  }
  throw new Error(`aucun port libre neuf après ${SONDES_MAX} essais`);
}

// Le port peut être pris entre la sonde et l'ouverture du serveur par Remotion (vu 1 fois sur 60) : jusqu'à 3 essais.
// `source` : d'où vient le port (un port réservé par la session du bac à sable, src/rendu/bac-a-sable.ts).
export async function avecPortLibre<T>(f: (port: number) => Promise<T>, source: () => Promise<number> = () => portLibre()): Promise<T> {
  for (let essai = 1; ; essai++) {
    try {
      return await f(await source());
    } catch (e) {
      if (essai >= 3 || !/to be used for the HTTP server, but it is not available/.test(String((e as Error)?.message))) throw e;
    }
  }
}

export async function lintFilm(dossier: string, film: Film): Promise<LintScene[]> {
  const { avecCodes } = await import("./preparer");
  const { avecDelaiImage, delaiImage, ouvrirSessionImages, sceneDeLImage } = await import("./bac-a-sable");
  const f = avecCodes(film, dossier);
  // Assemblage du dossier, partagé dans ce processus et supprimé ensuite (src/rendu/assemblage.ts) ; sans cache
  // webpack : le contrôle peut tourner pendant un rendu d'un autre processus.
  const { avecAssemblage } = await import("./assemblage");
  return avecAssemblage(dossier, (serveUrl) => controler(serveUrl, f, avecDelaiImage, delaiImage, ouvrirSessionImages, sceneDeLImage), { cache: false });
}

async function controler(serveUrl: string, f: Film, avecDelaiImage: typeof import("./bac-a-sable").avecDelaiImage, delaiImage: typeof import("./bac-a-sable").delaiImage,
  ouvrirSessionImages: typeof import("./bac-a-sable").ouvrirSessionImages, sceneDeLImage: typeof import("./bac-a-sable").sceneDeLImage): Promise<LintScene[]> {
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const images = controlesParScene(f);
  // Chrome du bac à sable (lot 0.4) : sans réseau, un port réservé par image.
  const session = await ouvrirSessionImages(images.flat().length + 1);
  const { navigateur, chromiumOptions } = session;
  const lignes: string[] = [];
  try {
    // Forfait gratuit (lot 1.3) : le contrôle voit le filigrane que le rendu posera (textes dessous, pastille lisible).
    const { contexteDuMoteur } = await import("../forfait/moteur");
    const { decisionForfait } = await import("../forfait/decision");
    const inputProps = { ...propsDeRendu(f), filigrane: (await decisionForfait(contexteDuMoteur())).filigrane };
    const composition = await session.avecPort((port) => selectComposition({ serveUrl, id: "film", inputProps, puppeteerInstance: navigateur, chromiumOptions, port }));
    for (const frame of images.flat()) {
      await avecDelaiImage(session.avecPort((port) => renderStill({
        serveUrl, composition, frame, inputProps, output: null, imageFormat: "jpeg", puppeteerInstance: navigateur, chromiumOptions, port, onDownload: session.onDownload,
        onBrowserLog: (log) => { if (log.text.includes(PREFIXE_LINT)) lignes.push(log.text); },
      })), delaiImage(), `l'image ${frame} (scène ${sceneDeLImage(f, frame)})`);
    }
    return rassemblerLint(lignes, images);
  } finally {
    await session.fermer();
  }
}
