// Rendu brut d'un compte gratuit (lot 1.3, cinquième retour du checker) : le film sans filigrane s'écrit dans un
// dossier temporaire à part (ms-brut-*), jamais dans le dossier du film ; film.mp4 n'y apparaît qu'après incrustation
// et contrôle, par déplacement. Le dossier brut est supprimé sur tout échec (`nettoyer`), à la fin du processus et à
// son arrêt (Ctrl+C, SIGTERM), comme les assemblages de Remotion (src/rendu/assemblage.ts).
import { copyFileSync, mkdtempSync, renameSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";

const PREFIXE = "ms-brut-";
const ouverts = new Set<string>();

// Seul un dossier ms-brut-* du dossier temporaire est jamais supprimé ici.
function supprimer(d: string) {
  const r = resolve(d);
  if (!basename(r).startsWith(PREFIXE) || !r.startsWith(resolve(tmpdir()) + sep)) return;
  rmSync(r, { recursive: true, force: true });
  ouverts.delete(d);
}
function toutSupprimer() { for (const d of [...ouverts]) supprimer(d); }
process.once("exit", toutSupprimer);
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
  process.once(signal, () => { toutSupprimer(); process.exit(code); });
}

export type EspaceBrut = { dossier: string; chemin: (nom: string) => string; livrer: (brut: string, destination: string) => void; nettoyer: () => void };

export function espaceBrut(): EspaceBrut {
  const dossier = mkdtempSync(join(tmpdir(), PREFIXE));
  ouverts.add(dossier);
  return {
    dossier,
    chemin: (nom) => {
      if (!ouverts.has(dossier)) throw new Error("espace brut déjà nettoyé");
      if (nom !== basename(nom)) throw new Error(`nom de fichier brut invalide : ${nom}`);
      return join(dossier, nom);
    },
    // Déplacement (copie puis suppression si le dossier temporaire est sur un autre volume).
    livrer: (brut, destination) => {
      try { renameSync(brut, destination); } catch { copyFileSync(brut, destination); unlinkSync(brut); }
    },
    nettoyer: () => supprimer(dossier),
  };
}
