// Enregistrement de l'écran sous Windows (lot 0.6) : orchestration pure, sans Electron. L'app y branche le filmeur
// (fenêtre cachée : getDisplayMedia + MediaRecorder, voir ecran-electron.ts) et la souris (uiohook-napi) ; les tests y
// branchent des faux. Le journal des clics démarre à l'instant où l'enregistrement démarre vraiment (rappel du
// filmeur), pas à la demande : les temps des clics sont alors ceux de la vidéo, sans décalage à corriger.
import { creerJournalSouris, type Taille } from "../../src/zoom/journal-souris";

export type Souris = {
  /** Écoute la souris ; les coordonnées arrivent déjà en points. Peut lever (permission, module absent). */
  demarrer(surDeplacement: (x: number, y: number) => void, surClic: (x: number, y: number) => void): void;
  arreter(): void;
};

export type DepsEcran = {
  /** Filme l'écran `secondes` s ; appelle `auDemarrage` quand l'enregistrement démarre ; rend le fichier WebM. */
  filmer(secondes: number, auDemarrage: () => void): Promise<Uint8Array>;
  ecranEnPoints(): Taille;
  souris: Souris;
  maintenant(): number; // secondes, horloge monotone
  ecrire(chemin: string, contenu: Uint8Array | string): void;
  noter?(message: string): void;
};

export type ResultatEcran = { video: string; clics: string | null };

export async function enregistrerEcranApp(deps: DepsEcran, demande: { secondes: number; video: string; clics: string }): Promise<ResultatEcran> {
  let journal: ReturnType<typeof creerJournalSouris> | null = null;
  let ecoute = false;
  try {
    const webm = await deps.filmer(demande.secondes, () => {
      const t0 = deps.maintenant();
      journal = creerJournalSouris(() => deps.maintenant() - t0, deps.ecranEnPoints());
      try {
        deps.souris.demarrer((x, y) => journal?.deplacement(x, y), (x, y) => journal?.clic(x, y));
        ecoute = true;
      } catch (e) {
        // Clics non journalisés (droits, module natif) : la vidéo se fait, sans zoom automatique.
        deps.noter?.(`clics non journalisés : ${(e as Error)?.message ?? e}`);
        journal = null;
      }
    });
    if (!webm.byteLength) throw new Error("l'enregistrement de l'écran est vide (autorisation refusée ou aucun écran)");
    deps.ecrire(demande.video, webm);
    if (journal) deps.ecrire(demande.clics, (journal as ReturnType<typeof creerJournalSouris>).contenu());
    return { video: demande.video, clics: journal ? demande.clics : null };
  } finally {
    if (ecoute) deps.souris.arreter();
  }
}
