// Préchargé par `bun test` (bunfig.toml). Avec MS_TESTS_LANCEMENTS=<fichier>, note chaque lancement « lourd » (Chrome,
// esbuild donc assemblage Remotion, Vite, wrangler, workerd, Electron) : une ligne « <fichier de test>\t<commande> ».
// scripts/tests.ts s'en sert pour vérifier que le groupe des fichiers légers, lancés ensemble dans un seul processus,
// ne lance rien de lourd (suite complète du 9 au 13/12 : Chrome, Vite et assemblages dans un même processus finissaient
// par se bloquer, sans cause trouvée). Sous Bun, child_process.spawn passe par Bun.spawn : Playwright, Remotion et
// esbuild sont vus ici.
import { appendFileSync } from "node:fs";

export const LANCEMENT_LOURD = /chrom|headless_shell|esbuild|(^|\/)vite(\s|$)|wrangler|workerd|electron/i;

/** Commande lisible d'un appel à Bun.spawn (tableau, ou objet { cmd }). */
export function commandeDe(args: unknown[]): string {
  const a = args[0] as unknown;
  const cmd = Array.isArray(a) ? a : (a && typeof a === "object" && Array.isArray((a as { cmd?: unknown }).cmd) ? (a as { cmd: unknown[] }).cmd : [a]);
  return cmd.map(String).join(" ");
}

/** Fichier de test d'une pile d'appels, ou « inconnu » (rappel de minuteur : la pile ne remonte pas au test). */
export function fichierDeLaPile(pile: string): string {
  return /([^/\\\s(]+\.test\.tsx?)/.exec(pile)?.[1] ?? "inconnu";
}

const journal = process.env.MS_TESTS_LANCEMENTS;
if (journal) {
  const original = Bun.spawn;
  (Bun as unknown as { spawn: (...a: unknown[]) => unknown }).spawn = function (this: unknown, ...args: unknown[]) {
    const commande = commandeDe(args);
    if (LANCEMENT_LOURD.test(commande)) appendFileSync(journal, `${fichierDeLaPile(new Error().stack ?? "")}\t${commande.slice(0, 200)}\n`);
    return (original as unknown as (...a: unknown[]) => unknown).apply(this, args);
  };
}
