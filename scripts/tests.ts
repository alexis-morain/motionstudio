// Suite complète des tests en plusieurs processus `bun test`, un à la fois (`bun run test`).
// Pourquoi : du 9 au 13/12, la suite dans un seul processus (`bun test tests`) échouait par intermittence, autrement à
// chaque fois (assemblages Remotion bloqués 180 s, service esbuild disparu, Chrome fermé, Vite injoignable), alors que
// chaque fichier seul passait. Cause exacte non trouvée (docs/sessions/lot-w5.md). Chaque fichier « lourd » (qui lance
// Chrome, Vite, wrangler, workerd, un rendu ou un assemblage) a donc son processus ; les fichiers légers passent ensemble.
// Le groupe léger est surveillé (tests/aides/lancements.ts) : un lancement lourd y fait échouer la suite, avec le nom
// du fichier à ajouter à LOURDS. Chaque processus a son dossier temporaire (préchargement, bunfig.toml).
//
//   bun run test             suite complète
//   bun scripts/tests.ts --chaque   chaque fichier dans son processus (relevé des lancements lourds de chacun)
//   bun scripts/tests.ts --liste     numérote les processus sans rien lancer ; --de N --a M : seulement les processus N à M
//                                    (la suite en tranches, quand elle ne tient pas dans le délai d'une commande)
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const RACINE = resolve(import.meta.dir, "..");
const TESTS = join(RACINE, "tests");

// Fichiers lourds, chacun dans son processus. Tenue à la main d'après les lancements relevés (`--chaque`, 13/12 :
// Chrome, chrome-headless-shell, esbuild, Vite ou workerd dans le processus des tests) ; tests/tests-lourds.test.ts et le
// contrôle du groupe léger (ci-dessous) disent quand un fichier manque. etude-blocage, sans lancement, suit les études.
export const LOURDS = [
  "app-libre-construit.test.ts",
  "chrome-sonde.test.ts", // lance de faux Chrome (scripts shell)
  "app-reglages-page.test.ts",
  "app-lecture-seule.test.ts",
  "assemblage.test.ts",
  "etude-a-part.test.ts",
  "etude-blocage.test.ts",
  "etude-service.test.ts",
  "etude.test.ts",
  "garde-telechargements.test.ts",
  "lint.test.ts",
  "partages.test.ts",
  "prise-en-main.test.ts",
  "rendu-libre.test.ts",
  "rendu-web.test.ts",
  "sauvegarde.test.ts",
  "scenes-piegees.test.ts",
  "studio-anglais.test.ts",
  "studio-cadre.test.ts", "studio-depenses.test.ts", "studio-exemples.test.ts",
  "studio-web-claude.test.ts",
  "studio-web-etude.test.ts",
  "studio-web-fournisseurs.test.ts",
  "studio-web-reference.test.ts",
  "studio-web-sans-service.test.ts",
  "studio-web-lint.test.ts",
  "studio-web-medias.test.ts",
  "studio-web-piper.test.ts",
  "studio-web-voix.test.ts",
  "studio-web.test.ts",
];

export type Bilan = { pass: number; fail: number; skip: number; echecs: { fichier: string; test: string }[] };

/** Bilan d'une sortie de `bun test` : totaux et tests en échec, rangés par fichier (en-têtes « tests/x.test.ts: »). */
export function lireSortie(sortie: string): Bilan {
  const nombre = (mot: string) => Number(new RegExp(`^\\s*(\\d+) ${mot}$`, "m").exec(sortie)?.[1] ?? 0);
  const echecs: Bilan["echecs"] = [];
  let fichier = "?";
  for (const l of sortie.split("\n")) {
    const entete = /^(tests\/\S+\.test\.tsx?):$/.exec(l);
    if (entete) fichier = entete[1].replace(/^tests\//, "");
    const e = /^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/.exec(l);
    if (e) echecs.push({ fichier, test: e[1] });
  }
  return { pass: nombre("pass"), fail: nombre("fail"), skip: nombre("skip"), echecs };
}

/** Lancements lourds notés par tests/aides/lancements.ts, un par fichier de test (le premier vu). */
export function lancementsParFichier(journal: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of journal.split("\n")) {
    const [f, c] = l.split("\t");
    if (f && c && !m.has(f)) m.set(f, c);
  }
  return m;
}

/** Groupes à lancer : un par fichier lourd présent, puis les légers ensemble (ou chacun seul avec `chaque`). */
export function groupes(fichiers: string[], chaque = false): { nom: string; fichiers: string[]; leger: boolean }[] {
  const lourds = fichiers.filter((f) => LOURDS.includes(f));
  const legers = fichiers.filter((f) => !LOURDS.includes(f));
  return [
    ...lourds.map((f) => ({ nom: f, fichiers: [f], leger: false })),
    ...(chaque ? legers.map((f) => ({ nom: f, fichiers: [f], leger: true })) : legers.length ? [{ nom: "légers", fichiers: legers, leger: true }] : []),
  ];
}

const duree = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);

async function principal() {
  const chaque = process.argv.includes("--chaque");
  const fichiers = readdirSync(TESTS).filter((f) => /\.test\.tsx?$/.test(f)).sort();
  const absents = LOURDS.filter((f) => !fichiers.includes(f));
  const journaux = mkdtempSync(join(tmpdir(), "ms-tests-journaux-"));
  const total: Bilan = { pass: 0, fail: 0, skip: 0, echecs: [] };
  const problemes: string[] = absents.map((f) => `LOURDS nomme un fichier absent : ${f}`);
  const debut = Date.now();
  const toutes = groupes(fichiers, chaque);
  if (process.argv.includes("--liste")) { for (const [i, g] of toutes.entries()) console.log(`${i + 1}\t${g.nom}`); return; }
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? Number(process.argv[i + 1]) : undefined; };
  const [de, a] = [arg("--de") ?? 1, arg("--a") ?? toutes.length];
  const liste = toutes.slice(de - 1, a);
  for (const [i, g] of liste.entries()) {
    const nomFichier = g.nom.replace(/[^\w.-]/g, "_");
    const lancements = join(journaux, `${nomFichier}.lancements`);
    const t = Date.now();
    const p = Bun.spawn(["bun", "test", ...g.fichiers.map((f) => `tests/${f}`)], {
      cwd: RACINE, stdout: "pipe", stderr: "pipe", env: { ...process.env, MS_TESTS_LANCEMENTS: lancements },
    });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    const sortie = out + err;
    writeFileSync(join(journaux, `${nomFichier}.log`), sortie);
    const b = lireSortie(sortie);
    // Fichier seul : un échec hors test (erreur de chargement, crochet) est rangé sous son nom.
    if (g.fichiers.length === 1) for (const e of b.echecs) if (e.fichier === "?") e.fichier = g.fichiers[0];
    if (code !== 0 && b.fail === 0) { b.fail = 1; b.echecs.push({ fichier: g.nom, test: `bun test sorti en code ${code} sans test en échec (voir le journal)` }); }
    total.pass += b.pass; total.fail += b.fail; total.skip += b.skip; total.echecs.push(...b.echecs);
    if (g.leger && existsSync(lancements)) {
      for (const [f, c] of lancementsParFichier(readFileSync(lancements, "utf8"))) {
        problemes.push(f === "inconnu"
          ? `lancement lourd dans le groupe léger, fichier non identifié (relancer avec --chaque) : ${c}`
          : `${f} lance ${c.split(" ")[0].split("/").pop()} : l'ajouter à LOURDS (scripts/tests.ts)`);
      }
    }
    console.log(`[${de + i}/${toutes.length}] ${g.nom} : ${b.pass} pass, ${b.fail} fail, ${b.skip} skip (${duree(Date.now() - t)})`);
  }
  console.log(`\n${total.pass} pass, ${total.fail} fail, ${total.skip} skip, ${liste.length} processus, ${duree(Date.now() - debut)}`);
  if (total.echecs.length) {
    console.log("\nÉchecs :");
    const parFichier = new Map<string, string[]>();
    for (const e of total.echecs) parFichier.set(e.fichier, [...(parFichier.get(e.fichier) ?? []), e.test]);
    for (const [f, tests] of parFichier) { console.log(`  ${f}`); for (const t of tests) console.log(`    - ${t}`); }
  }
  if (problemes.length) { console.log("\nRépartition :"); for (const p of problemes) console.log(`  - ${p}`); }
  if (total.fail || problemes.length) {
    console.log(`\nJournaux : ${journaux}`);
    process.exit(1);
  }
  rmSync(journaux, { recursive: true, force: true });
}

if (import.meta.main) await principal();
