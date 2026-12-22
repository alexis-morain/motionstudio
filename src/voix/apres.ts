// Après la synthèse des voix : durée réelle, voix raccourcies (sauf garderVoix), retrait ou fusion d'une scène quand
// la durée vient du nombre de scènes (appliqué avec ajusterScenes), écart à la durée visée. Partagé par `ms voix` et
// l'outil MCP proposer_storyboard (retour du checker : le MCP n'avait pas --garder-voix, et ses erreurs ne partaient
// que sur stderr) : chaque étape écrit ses lignes dans `messages`, erreurs comprises.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dureeFilmImages, FPS, type Film } from "../film/schema";
import { cibleDuree, ecartDuree, lireDuree } from "../modeles";
import type { AppelTexte, Claude } from "../claude";

export type OptionsApres = {
  garderVoix?: boolean;
  ajusterScenes?: boolean;
  appel?: Claude | AppelTexte;
  // Synthèse des voix (par défaut voixDuFilm) : rend le film avec les durées des voix.
  synthese?: (dossier: string) => Promise<Film>;
  journal?: (m: string) => void;
  // Film déjà synthétisé (ms voix fait la première synthèse avec la voix choisie) : pas de nouvelle synthèse.
  film?: Film;
};

const message = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);

export async function voixEtDuree(dossier: string, o: OptionsApres = {}): Promise<{ secondes: number; messages: string[] }> {
  const messages: string[] = [];
  const noter = (m: string) => { messages.push(m); o.journal?.(m); };
  const synthese = o.synthese ?? (async (d: string) => (await import("./voix")).voixDuFilm(d).then((r) => r.film));
  let secondes = dureeFilmImages(o.film ?? (await synthese(dossier))) / FPS;
  if (!o.garderVoix) {
    const { raccourcirVoix } = await import("./raccourcir");
    const r = await raccourcirVoix(dossier, { reelle: secondes, appel: o.appel, synthese, journal: noter })
      .catch((e) => { noter(`  voix non raccourcies : ${message(e)}`); return null; });
    if (r) secondes = r.apres;
  }
  const { ajusterStructure } = await import("./structure");
  const st = await ajusterStructure(dossier, { reelle: secondes, appliquer: o.ajusterScenes, appel: o.appel, synthese, journal: noter })
    .catch((e) => { noter(`  scènes non ajustées : ${message(e)}`); return null; });
  if (st?.applique) secondes = st.apres;
  const fp = join(dossier, "projet.json");
  const projet = existsSync(fp) ? JSON.parse(readFileSync(fp, "utf8")) : {};
  const ecart = ecartDuree(secondes, cibleDuree(projet.modele ?? "lancement", lireDuree(projet.duree)));
  if (ecart) noter(`  attention : ${ecart}`);
  return { secondes, messages };
}
