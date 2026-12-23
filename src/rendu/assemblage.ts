// Assemblages Remotion (lot garde-remotion) : `bundle()` copie l'appli et le dossier du film (publicDir) dans un
// dossier remotion-webpack-bundle-* du dossier temporaire et ne le supprime jamais : 155 Go le 8/12, disque plein.
// Ici, un assemblage par état du dossier de film et par processus, partagé par les rendus, aperçus, contrôles de mise en page et
// exports qui se suivent ; quand plus personne ne s'en sert, il est supprimé après un court délai de garde (l'opération
// suivante du même processus le réutilise : boucle du storyboard, rendu puis contrôle), aussi après un échec, et à la
// sortie du processus (fin normale, erreur, Ctrl+C, arrêt).
import { estTravailDesCouts } from "../couts";
import { readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { RACINE, TRAVAIL } from "../chemins";
export const PREFIXE_ASSEMBLAGE = "remotion-webpack-bundle-";

type Assembleur = (dossier: string, cache: boolean) => Promise<string>;

// Ce que dit un assemblage bloqué : les autres rendus ou séries de tests de la machine (cache webpack partagé), et si le
// service esbuild de ce processus (enfant lancé au premier assemblage, sans lequel webpack attend sans fin) vit encore.
// `ps -Ao pid=,ppid=,command=` en entrée : pur, testé (tests/assemblage.test.ts).
export function expliquerBlocage(ps: string, pid: number): string {
  const lignes = ps.split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), commande: m[3] }));
  const esbuild = lignes.some((l) => l.ppid === pid && /esbuild\S*\s.*--service=/.test(l.commande));
  const autres = lignes.filter((l) => l.pid !== pid && l.ppid !== pid && /\bbun\b.*(\btest\b|ms\.ts\s+(rendre|film|lint|ui|libre|exporter|demande))|remotion\b.*\brender\b/.test(l.commande))
    .map((l) => `${l.pid} ${l.commande.slice(0, 100)}`);
  return [
    autres.length ? `Autres rendus ou séries de tests en cours sur la machine : ${autres.join(" ; ")}. Relancer seul.` : "Aucun autre rendu ni série de tests sur la machine.",
    esbuild ? "Service esbuild de ce processus vivant." : "Service esbuild de ce processus absent : arrêté par un tiers, l'assemblage ne peut plus finir dans ce processus.",
  ].join(" ");
}
function etatBlocage(): string {
  try { return expliquerBlocage(Bun.spawnSync(["ps", "-Ao", "pid=,ppid=,command="]).stdout.toString(), process.pid); } catch { return ""; }
}
// Un assemblage a bloqué une fois 10 min (deux rendus simultanés, cache webpack partagé), d'où un délai. Mais sans cache
// (contrôle de mise en page, aperçu), webpack calcule longtemps à 91 % sans annoncer d'avancement : plus de 180 s sur un
// Mac très chargé (23/12). Lent n'est pas bloqué : toutes les 180 s, on n'abandonne que si le processus n'a presque pas
// calculé (il attend une réponse qui ne viendra pas), et au bout de 10 min dans tous les cas.
export const TRANCHE_ASSEMBLAGE = 180_000;
export const MAX_ASSEMBLAGE = 600_000;
/** `ecoule` et `calcul` (temps processeur de la tranche écoulée) en ms. Pur, testé. */
export function assemblageBloque(ecoule: number, calcul: number): boolean {
  return ecoule >= MAX_ASSEMBLAGE || calcul < TRANCHE_ASSEMBLAGE * 0.02;
}
const processeur = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
// Page du bundle durcie (CSP du bac à sable, lot 0.4) avant tout rendu.
const assembleurRemotion: Assembleur = async (dossier, cache) => {
  const [{ bundle }, { durcirBundle }] = await Promise.all([import("@remotion/bundler"), import("./bac-a-sable")]);
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let avancement = 0;
  const delai = new Promise<never>((_, rejeter) => {
    const debut = Date.now();
    const surveiller = (avant: number) => {
      const reste = MAX_ASSEMBLAGE - (Date.now() - debut);
      minuteur = setTimeout(() => {
        const ecoule = Date.now() - debut, maintenant = processeur();
        if (assemblageBloque(ecoule, maintenant - avant)) rejeter(new Error(`assemblage bloqué depuis ${Math.round(ecoule / 1000)} s (webpack arrêté à ${avancement} %). ${etatBlocage()}`));
        else surveiller(maintenant);
      }, Math.max(1, Math.min(TRANCHE_ASSEMBLAGE, reste)));
    };
    surveiller(processeur());
  });
  let abandonne = false;
  // rootDir : racine de Remotion, où webpack range son cache (node_modules/.cache/webpack du package.json le plus
  // proche). Par défaut, celle des sources : dans l'app, Resources/moteur, que le cache cassait (signature, régression
  // du 13/12) ou ne pouvait pas écrire. Toujours le dossier de travail : le dépôt hors de l'app (inchangé), userData dedans.
  const fait = bundle({ entryPoint: join(RACINE, "src/index.ts"), publicDir: dossier, enableCaching: cache, rootDir: TRAVAIL, onProgress: (p) => { avancement = p; } });
  // Noté dès qu'il existe (supprimé à la sortie) ; fini après le délai : supprimé tout de suite.
  fait.then((c) => { chemins.add(c); if (abandonne) supprimer(c); }, () => {});
  try {
    return durcirBundle(await Promise.race([fait, delai]));
  } catch (e) {
    abandonne = true;
    throw e;
  } finally {
    clearTimeout(minuteur);
  }
};
let assembleur = assembleurRemotion;
// Délai de garde (ms) après la dernière utilisation ; MS_GARDE_ASSEMBLAGE le change.
let garde: number | null = null;
const delaiGarde = () => garde ?? (Number(process.env.MS_GARDE_ASSEMBLAGE) >= 0 && process.env.MS_GARDE_ASSEMBLAGE ? Number(process.env.MS_GARDE_ASSEMBLAGE) : 30_000);

// `bundle()` copie le dossier du film à l'assemblage : un fichier ajouté, réécrit ou retiré ensuite (voix, image, par
// le studio ou le serveur MCP) n'y serait pas. Un assemblage ne vaut donc que pour un état du dossier : son empreinte
// (chemins, tailles et dates de modification de tous les fichiers, sous-dossiers compris), relevée à chaque
// utilisation (quelques millisecondes). Sorties du rendu, que le film ne lit pas, hors empreinte : rendu puis contrôle
// réutilisent le même assemblage.
const HORS_EMPREINTE = new Set(["film.mp4", "vignette.jpg", "rendus", "exports", "rendu.json", "lint.json", "couts.json", "travail.log"]);
export function empreinteDossier(dossier: string): string {
  const lignes: string[] = [];
  const parcourir = (rel: string) => {
    let noms: string[];
    try { noms = readdirSync(join(dossier, rel)); } catch { return; }
    for (const nom of noms.sort()) {
      if (!rel && (HORS_EMPREINTE.has(nom) || estTravailDesCouts(nom))) continue;
      const r = rel ? `${rel}/${nom}` : nom;
      let st;
      try { st = statSync(join(dossier, r)); } catch { continue; }
      if (st.isDirectory()) { lignes.push(`${r}/`); parcourir(r); } else lignes.push(`${r}\t${st.size}\t${st.mtimeMs}`);
    }
  };
  parcourir("");
  return Bun.hash(lignes.join("\n")).toString(36);
}

type Entree = { dossier: string; promesse: Promise<string>; utilisateurs: number; perime?: boolean; minuteur?: ReturnType<typeof setTimeout> };
const entrees = new Map<string, Entree>();
const chemins = new Set<string>(); // assemblages faits par ce processus, à supprimer

// Dossier d'assemblage de Remotion dans le dossier temporaire, et rien d'autre (garde-fou avant suppression).
export function estDossierAssemblage(p: string): boolean {
  let t: string;
  try { t = realpathSync(tmpdir()); } catch { t = resolve(tmpdir()); }
  const a = resolve(p);
  const dans = (racine: string) => a.startsWith(racine + sep) && !a.slice(racine.length + 1).includes(sep);
  return basename(a).startsWith(PREFIXE_ASSEMBLAGE) && (dans(t) || dans(resolve(tmpdir())));
}

function supprimer(chemin: string) {
  chemins.delete(chemin);
  if (estDossierAssemblage(chemin)) rmSync(chemin, { recursive: true, force: true });
}

function oublier(cle: string) {
  const e = entrees.get(cle);
  if (!e || e.utilisateurs > 0) return;
  if (e.minuteur) clearTimeout(e.minuteur);
  entrees.delete(cle);
  e.promesse.then(supprimer, () => {});
}

// L'assemblage du dossier, le temps de `f` ; retiré ensuite (après le délai de garde), même si `f` échoue.
// `cache` : cache webpack (rendu : plus rapide) ; le contrôle de mise en page s'en passe (il tourne pendant un rendu
// d'un autre processus, qui partagerait le cache).
export async function avecAssemblage<T>(dossier: string, f: (serveUrl: string) => Promise<T>, o: { cache?: boolean } = {}): Promise<T> {
  const chemin = resolve(dossier);
  const cle = `${chemin}\0${empreinteDossier(chemin)}`;
  let e = entrees.get(cle);
  if (!e) {
    // Dossier changé : les assemblages de ses états précédents sont périmés, supprimés dès que libres.
    for (const [k, autre] of entrees) {
      if (autre.dossier !== chemin) continue;
      autre.perime = true;
      oublier(k);
    }
    const promesse = assembleur(chemin, o.cache ?? true);
    e = { dossier: chemin, promesse, utilisateurs: 0 };
    entrees.set(cle, e);
    promesse.then((c) => { chemins.add(c); }, () => { if (entrees.get(cle) === e) entrees.delete(cle); });
  }
  if (e.minuteur) { clearTimeout(e.minuteur); e.minuteur = undefined; }
  e.utilisateurs += 1;
  try {
    return await f(await e.promesse);
  } finally {
    e.utilisateurs -= 1;
    if (e.utilisateurs === 0 && entrees.get(cle) === e) {
      const d = e.perime ? 0 : delaiGarde();
      if (d === 0) oublier(cle);
      else {
        e.minuteur = setTimeout(() => oublier(cle), d);
        (e.minuteur as { unref?: () => void }).unref?.();
      }
    }
  }
}

// Assemblage fait ailleurs (scripts d'essai) : supprimé à la sortie du processus.
export function noterAssemblage(chemin: string) { chemins.add(chemin); }

// Supprime tout de suite les assemblages de ce processus (sortie, tests).
export function libererAssemblages() {
  for (const e of entrees.values()) if (e.minuteur) clearTimeout(e.minuteur);
  entrees.clear();
  for (const c of [...chemins]) supprimer(c);
}

process.once("exit", libererAssemblages);
// Ctrl+C ou arrêt : sans gestionnaire, Bun sort sans « exit » ; on nettoie puis on sort avec le code usuel.
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
  process.once(signal, () => { libererAssemblages(); process.exit(code); });
}

export const pourLesTests = {
  definirAssembleur: (a: ((dossier: string) => Promise<string>) | null) => { assembleur = a ? (d) => a(d) : assembleurRemotion; },
  definirGarde: (ms: number | null) => { garde = ms; },
};
