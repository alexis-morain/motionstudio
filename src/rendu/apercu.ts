// Aperçu d'une scène seule : images fixes à quelques instants, contrôle de mise en page sur ces images et erreurs
// de la scène (compilation, exécution), dans un ou plusieurs formats. Sert la boucle d'écriture des scènes libres :
// tout ce qui sort d'ici peut être renvoyé au modèle en clair. Un seul rendu à la fois sur la machine.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { decrireDefaut, estAvis, PREFIXE_LINT, type Defaut } from "../film/mise-en-page";
import { FPS, type Film, type Format } from "../film/schema";
import { avecDelaiImage, delaiImage, erreurLibre, lignesBac, ouvrirSessionImages } from "./bac-a-sable";
import { propsDeRendu } from "./lint";
import { avecCodes } from "./preparer";

const SCENE_EN_ERREUR = "scène en erreur";

export type ImageApercu = { format: Format; part: number; chemin: string };
export type ResultatApercu = { images: ImageApercu[]; defauts: string[]; erreurs: string[] };

import { filmDApercu, imagesDeLaScene } from "../libre/apercu-commun";
export { filmDApercu, imagesDeLaScene } from "../libre/apercu-commun";

export async function apercuScene(dossier: string, film: Film, index: number, options: {
  formats?: Format[]; parts?: number[]; sortie: string; prefixe: string; partsAutres?: number[]; delai?: number;
}): Promise<ResultatApercu> {
  // Assemblage partagé dans ce processus, supprimé ensuite (src/rendu/assemblage.ts).
  const { avecAssemblage } = await import("./assemblage");
  return avecAssemblage(dossier, (serveUrl) => apercuAvec(serveUrl, dossier, film, index, options), { cache: false });
}

async function apercuAvec(serveUrl: string, dossier: string, film: Film, index: number, options: Parameters<typeof apercuScene>[3]): Promise<ResultatApercu> {
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const formats = options.formats ?? [film.format];
  const partsDe = (k: number) => (k === 0 ? options.parts ?? [0.2, 0.6, 0.95] : options.partsAutres ?? [0.95]);
  // Chrome du bac à sable (lot 0.4) : sans réseau, un port réservé par image et par format.
  const session = await ouvrirSessionImages(formats.reduce((n, _, k) => n + partsDe(k).length + 1, 0));
  const { navigateur, chromiumOptions } = session;
  mkdirSync(options.sortie, { recursive: true });
  const images: ImageApercu[] = [];
  const defauts: string[] = [];
  const erreurs = new Set<string>();
  try {
    formats: for (const [k, format] of formats.entries()) {
      const f = avecCodes(filmDApercu({ ...film, format }, index), dossier);
      const n = Math.round(f.scenes[0].duree * FPS);
      // Format du film : plusieurs instants ; autres formats : les instants de `partsAutres` (la fin par défaut).
      const parts = partsDe(k);
      const cadres = imagesDeLaScene(n, parts, f.scenes.length > 1);
      const inputProps = { ...propsDeRendu(f), imagesLint: cadres };
      const composition = await session.avecPort((port) => selectComposition({ serveUrl, id: "film", inputProps, puppeteerInstance: navigateur, chromiumOptions, port }));
      for (const [i, frame] of cadres.entries()) {
        const chemin = join(options.sortie, `${options.prefixe}-${format.replace(":", "x")}-${Math.round(parts[i] * 100)}.png`);
        // Scène en erreur (compilation, exécution, bac à sable) : l'image peut ne jamais finir (attente de la sonde de
        // mise en page) ; 2 s après la première erreur, on la laisse et on arrête l'aperçu, la raison est connue.
        let couper: () => void = () => undefined;
        const coupe = new Promise<never>((_, rejeter) => {
          couper = () => setTimeout(() => rejeter(new Error(SCENE_EN_ERREUR)), 2000);
        });
        coupe.catch(() => undefined);
        session.garde.surRefus = () => couper();
        try {
          // Un port neuf par image (voir avecPortLibre dans lint.ts : sinon « cancelled » sur une vidéo).
          const rendu = session.avecPort((port) => renderStill({
            serveUrl, composition, frame, inputProps, output: chemin, puppeteerInstance: navigateur, chromiumOptions, port, onDownload: session.onDownload,
            onBrowserLog: (log) => {
              const t = log.text;
              const e = erreurLibre(t);
              if (e) { erreurs.add(e); couper(); }
              if (!t.includes(PREFIXE_LINT)) return;
              const m = JSON.parse(t.slice(t.indexOf(PREFIXE_LINT) + PREFIXE_LINT.length));
              if (m.erreur) erreurs.add(`contrôle de mise en page impossible : ${m.erreur}`);
              const moment = `à ${Math.round(parts[i] * 100)} % de la scène, en ${format}`;
              for (const d of (m.defauts ?? []) as Defaut[]) if (!estAvis(d)) defauts.push(`${decrireDefaut(1, d).replace(/^scène 1 : /, "")} (${moment})`);
            },
          }));
          rendu.catch(() => undefined);
          await avecDelaiImage(Promise.race([rendu, coupe]), options.delai ?? delaiImage(), `l'image ${frame} de la scène (${format})`);
          images.push({ format, part: parts[i], chemin });
        } catch (e) {
          const message = String((e as Error)?.message ?? e).split("\n")[0].slice(0, 400);
          if (message === SCENE_EN_ERREUR) break formats;
          // Image sans fin : la page est bloquée, les formats suivants le seraient aussi.
          if (/n'a pas fini en/.test(message)) { erreurs.add(message); break formats; }
          erreurs.add(`la scène plante au rendu (${format}, image ${frame}) : ${message}`);
          break;
        }
      }
    }
  } finally {
    await session.fermer();
  }
  // Requêtes refusées par le garde : une scène qui a tenté de sortir, rapportée à la boucle d'écriture.
  for (const l of [...session.erreurs, ...lignesBac(session.garde.refusees)]) erreurs.add(l);
  return { images, defauts: [...new Set(defauts)], erreurs: [...erreurs] };
}
