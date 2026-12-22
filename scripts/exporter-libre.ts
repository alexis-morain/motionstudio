// Export du dépôt public (plan 2026-12-22) : le dépôt de travail ne devient JAMAIS public, son historique porte des
// documents internes (invités de la bêta avec leurs adresses, journal, notes d'infra). Ce script copie les fichiers
// suivis du commit courant qui sont dans la liste publiée, dans un dossier neuf avec un historique neuf (un commit).
//   bun scripts/exporter-libre.ts <dossier-sortie> [--sans-git]
// Il ne pousse rien. Le dossier de sortie doit ne pas exister ou être vide. Après l'export, un contrôle relit chaque
// fichier texte : une adresse mail hors liste permise, une clé ou un chemin interne arrête tout.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const RACINE = join(import.meta.dir, "..");

/**
 * Ce qui part, à la racine : une liste fermée. Un dossier ou un fichier neuf à la racine ne part pas tant qu'il n'est
 * pas ajouté ici (retour du checker du 22/12 : une liste d'exclusion laissait passer tout fichier interne rangé ailleurs).
 * Restent dehors : docs/ (journal, sessions, bêta avec des données de tiers, analyses de concurrents), plans/, essais/,
 * CLAUDE.md, PRODUCT.md, opencode.json (consignes et réglages de l'assistant d'Alexis).
 */
export const PUBLIES = [
  ".github/", "app/", "bibliotheque/", "bruitages/", "musiques/", "outils/", "patches/", "polices/", "scripts/", "service/", "site/", "src/", "tests/", "ui/",
  ".gitignore", "CONTRIBUTING.md", "DESIGN.md", "LICENCES-TIERCES.md", "LICENSE", "NOTICE.md", "README.md", "bun.lock", "bunfig.toml", "package.json",
];
/** Dans ce qui part, ce qui reste quand même dehors. */
export const EXCLUS = ["site/captures/"];
const dans = (liste: string[], chemin: string) => liste.some((e) => (e.endsWith("/") ? chemin.startsWith(e) : chemin === e));
// Fichiers d'environnement et de secrets, où qu'ils soient.
const SENSIBLE = /(^|\/)(\.env(\..*)?|\.dev\.vars|.*\.(pem|p12|key|jeton))$/;
export const aExporter = (chemin: string): boolean => dans(PUBLIES, chemin) && !dans(EXCLUS, chemin) && !SENSIBLE.test(chemin);

// Adresses permises dans le dépôt public : le contact du projet, l'expéditeur du service, les adresses d'exemple des tests.
const MAILS_PERMIS = /^(alexis@morain\.fr|motionstudio@saasradar\.fr|hi@remotion\.dev|git@github\.com|noreply@anthropic\.com|.*@(exemple|example)\.(fr|com|org|net)|.*@users\.noreply\.github\.com)$/i;
// Adresses fabriquées des tests (canonisation des adresses Gmail, etc.) : chemin → adresses.
const MAILS_DE_TEST: Record<string, RegExp> = {
  "tests/service-forfaits.test.ts": /^((jean\.dupont|j\.e\.a\.n\.dupont|jeandupont)(\+\w+)?@(gmail|googlemail)\.com|quelquun@yopmail\.com)$/i,
};
// Dans tests/ seulement : domaines d'une lettre et boîtes inventées (a@b.fr, p0@x.fr, robot@spam.fr).
const MAIL_FABRIQUE = /^[\w.+-]+@([a-z]\.fr|spam\.fr)$/i;
// Ce fichier et son test citent exprès ce qu'ils interdisent.
const HORS_CONTROLE = ["scripts/exporter-libre.ts", "tests/exporter-libre.test.ts"];
const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const INTERDITS: [string, RegExp][] = [
  ["clé Anthropic", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["clé Stripe", /\b(sk|rk)_live_[A-Za-z0-9]{16,}/],
  ["secret de webhook", /\bwhsec_[A-Za-z0-9]{24,}/],
  ["clé Google", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["jeton GitHub", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["clé privée", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["chemin du Mac d'Alexis", /\/Users\/alex-pack\//],
  ["chemin d'une machine", /\/Users\/(?!<|vous\/|toi\/|moi\/|\$|\*|Shared\/)[A-Za-z0-9._-]+\//],
  ["adresse Tailscale", /\b100\.66\.20\.32\b(?!["' ]*,?\s*"http)/],
];

export type Defaut = { chemin: string; quoi: string; extrait: string };

/** Défauts d'un fichier texte destiné au dépôt public. */
export function scruter(chemin: string, texte: string): Defaut[] {
  const d: Defaut[] = [];
  if (HORS_CONTROLE.includes(chemin)) return d;
  const test = chemin.startsWith("tests/");
  for (const m of texte.match(MAIL) ?? []) {
    // « @2x.png », « @remotion/renderer.x » : pas des adresses.
    if (/\.(png|jpe?g|webp|svg|js|ts|tsx|json|css|woff2?|patch)$/i.test(m) || /@\d+(\.\d+)+$/.test(m)) continue;
    if (MAILS_PERMIS.test(m) || MAILS_DE_TEST[chemin]?.test(m) || (test && MAIL_FABRIQUE.test(m))) continue;
    d.push({ chemin, quoi: "adresse mail hors liste", extrait: m });
  }
  for (const [quoi, motif] of INTERDITS) {
    // Les tests des gardes d'adresses citent des adresses privées exprès.
    // Les tests citent exprès des adresses privées (gardes d'adresses) et de fausses clés (refus d'une clé par le service).
    if (test && (quoi === "adresse Tailscale" || quoi === "clé Anthropic" || quoi === "chemin d'une machine")) continue;
    const m = motif.exec(texte);
    if (m) d.push({ chemin, quoi, extrait: m[0].slice(0, 24) });
  }
  return d;
}

// Formats connus, non lus. Tout autre fichier est lu comme du texte ; un octet nul dans un format inconnu arrête l'export.
const BINAIRE = /\.(png|jpe?g|webp|gif|ico|mp4|webm|mp3|wav|woff2?|ttf|otf|icns|wasm|onnx)$/i;

function lancer(cmd: string[], cwd: string, entree?: Uint8Array): Uint8Array {
  const r = Bun.spawnSync(cmd, { cwd, stdin: entree, stdout: "pipe", stderr: "pipe", env: process.env });
  if (r.exitCode !== 0) throw new Error(`${cmd.join(" ")} : ${r.stderr.toString().slice(-600)}`);
  return r.stdout;
}

function fichiers(racine: string, sous = ""): string[] {
  return readdirSync(join(racine, sous)).flatMap((n) => {
    if (n === ".git") return [];
    const c = sous ? `${sous}/${n}` : n;
    return lstatSync(join(racine, c)).isDirectory() ? fichiers(racine, c) : [c];
  });
}

export function controler(dossier: string): Defaut[] {
  return fichiers(dossier).flatMap((c) => {
    if (!aExporter(c)) return [{ chemin: c, quoi: "fichier interne exporté", extrait: c }];
    if (lstatSync(join(dossier, c)).isSymbolicLink()) return [{ chemin: c, quoi: "lien symbolique", extrait: c }];
    if (BINAIRE.test(c)) return [];
    const octets = readFileSync(join(dossier, c));
    if (octets.includes(0)) return [{ chemin: c, quoi: "fichier binaire d'un format non prévu", extrait: c }];
    return scruter(c, octets.toString("utf8"));
  });
}

export function exporter(sortie: string, o: { git?: boolean; source?: string } = {}): { fichiers: number; defauts: Defaut[] } {
  const source = o.source ?? RACINE;
  const cible = resolve(sortie);
  if (existsSync(cible) && readdirSync(cible).length) throw new Error(`${cible} existe et n'est pas vide : l'export refuse d'écrire dedans`);
  const sale = new TextDecoder().decode(lancer(["git", "status", "--porcelain"], source)).trim();
  if (sale) throw new Error("le dépôt a des changements non commités : l'export part du dernier commit, commite d'abord");
  const suivis = new TextDecoder().decode(lancer(["git", "ls-files", "-z"], source)).split("\0").filter(Boolean).filter(aExporter);
  const neuf = !existsSync(cible);
  mkdirSync(cible, { recursive: true });
  let defauts: Defaut[];
  try {
    const archive = lancer(["git", "archive", "--format=tar", "HEAD", "--", ...suivis], source);
    lancer(["tar", "-xf", "-", "-C", cible], source, archive);
    defauts = controler(cible);
  } catch (e) {
    // Rien ne reste d'un export interrompu (le dossier était vide ou absent : on ne retire que ce qu'on a écrit).
    for (const n of readdirSync(cible)) rmSync(join(cible, n), { recursive: true, force: true });
    if (neuf) rmSync(cible, { recursive: true, force: true });
    throw e;
  }
  if (!defauts.length && o.git !== false) {
    lancer(["git", "init", "-q", "-b", "main"], cible);
    lancer(["git", "add", "-A"], cible);
    lancer(["git", "commit", "-q", "-m", "MotionStudio, version libre (AGPL-3.0-or-later)"], cible);
  }
  return { fichiers: suivis.length, defauts };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const sortie = args.find((a) => !a.startsWith("--"));
  if (!sortie) { console.error("usage : bun scripts/exporter-libre.ts <dossier-sortie> [--sans-git]"); process.exit(2); }
  const r = exporter(sortie, { git: !args.includes("--sans-git") });
  if (r.defauts.length) {
    for (const d of r.defauts) console.error(`${d.chemin} : ${d.quoi} (${d.extrait})`);
    console.error(`\n${r.defauts.length} défaut(s) : rien n'est commité dans ${resolve(sortie)}. Corrige la source ou la liste permise, puis relance dans un dossier vide.`);
    process.exit(1);
  }
  console.log(`${r.fichiers} fichiers exportés dans ${resolve(sortie)}${args.includes("--sans-git") ? ", sans dépôt git" : ", un commit sur main, rien de poussé"}.`);
}
