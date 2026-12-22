// Préchargé par `bun test` (bunfig.toml, lot garde-remotion) : toute la série écrit ses fichiers temporaires dans un
// dossier à elle (TMPDIR), supprimé en entier à la fin, même après un échec ou un Ctrl+C. Avant, chaque série laissait
// des milliers de dossiers ms-*, studio-* et des assemblages Remotion dans le dossier temporaire du Mac (disque plein le
// 8/12). Les processus fils lancés avec `env: process.env` en héritent ; ceux lancés sans `env` gardent le TMPDIR du
// démarrage (Bun), d'où le nettoyage de leurs propres dossiers par le moteur.
import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export const PREFIXE_TEMP_TESTS = "ms-tests-";
const dossier = mkdtempSync(join(tmpdir(), PREFIXE_TEMP_TESTS));
process.env.TMPDIR = dossier;

const nettoyer = () => { if (basename(dossier).startsWith(PREFIXE_TEMP_TESTS)) rmSync(dossier, { recursive: true, force: true }); };
// `bun test` n'émet pas « exit » : un afterAll du préchargement s'exécute une fois, à la fin de la série.
afterAll(nettoyer);
process.once("exit", nettoyer);
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) process.once(signal, () => { nettoyer(); process.exit(code); });
