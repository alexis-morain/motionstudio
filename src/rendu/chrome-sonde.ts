// Garde-fou du Chrome de rendu (23/12). Le chrome-headless-shell 158 de Remotion s'est mis à bloquer sur un Mac sans
// rien dire (docs/sessions/2026-12-23-chrome-158-bloque.md) : le rendu attendait 28 s puis échouait sur « Waiting for
// root component ». Avant un rendu ou un contrôle de mise en page, un essai de 5 s sur une page minimale
// (requestAnimationFrame) ; s'il bloque, le chrome-headless-shell de Playwright (installé pour l'étude des sites) prend
// le relais, sinon une erreur dit quoi faire. `ms verifier` fait le même essai.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ecrirePreferences, preferencesDuDisque } from "../preferences";

type Env = Record<string, string | undefined>;
export type Sonde = { ok: true; ms: number } | { ok: false; raison: string };

export const DELAI_SONDE_MS = 5000;
const MARQUE = "ms-raf-ok";
// Page minimale : le texte n'apparaît que si la page tourne vraiment (une image dessinée).
const PAGE = `data:text/html,<body><script>requestAnimationFrame(()=>{document.body.textContent="${MARQUE}"})</script></body>`;
const secondes = (ms: number) => String(ms / 1000).replace(".", ",");

export class ErreurChrome extends Error {
  readonly definitive = true;
}

// Tue le Chrome et tous ses processus (GPU, rendu) : un Chrome bloqué ignore SIGTERM, et ses enfants restaient orphelins.
function tuerGroupe(pid: number | undefined) {
  if (!pid) return;
  if (process.platform === "win32") { spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" }); return; }
  try { process.kill(-pid, "SIGKILL"); } catch { try { process.kill(pid, "SIGKILL"); } catch { /* déjà fini */ } }
}

/** Lance `chemin` sur la page minimale ; ok si elle a tourné avant `delaiMs`. Le processus est tué dans tous les cas. */
export function sonderChrome(chemin: string, delaiMs = DELAI_SONDE_MS): Promise<Sonde> {
  const debut = Date.now();
  return new Promise((resoudre) => {
    let sortie = "";
    let fini = false;
    const p = spawn(chemin, ["--headless", "--dump-dom", "--virtual-time-budget=1000", "--no-first-run", PAGE], {
      detached: process.platform !== "win32", stdio: ["ignore", "pipe", "ignore"],
    });
    const finir = (r: Sonde) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      tuerGroupe(p.pid);
      resoudre(r);
    };
    const minuteur = setTimeout(() => finir({ ok: false, raison: `pas de réponse en ${secondes(delaiMs)} s` }), delaiMs);
    p.stdout?.on("data", (d: Buffer) => {
      sortie += d.toString();
      if (sortie.includes(MARQUE)) finir({ ok: true, ms: Date.now() - debut });
    });
    p.on("error", (e) => finir({ ok: false, raison: `lancement impossible : ${e.message}` }));
    p.on("exit", (code) => setTimeout(() => finir(sortie.includes(MARQUE) ? { ok: true, ms: Date.now() - debut } : { ok: false, raison: `la page d'essai n'a pas tourné (code ${code})` }), 50));
  });
}

/** Dossiers où Playwright range ses navigateurs, PLAYWRIGHT_BROWSERS_PATH d'abord. */
export function dossiersPlaywright(env: Env = process.env, plateforme: string = process.platform, maison: string = homedir()): string[] {
  const parDefaut = plateforme === "darwin" ? join(maison, "Library", "Caches", "ms-playwright")
    : plateforme === "win32" ? join(env.LOCALAPPDATA || join(maison, "AppData", "Local"), "ms-playwright")
    : join(env.XDG_CACHE_HOME || join(maison, ".cache"), "ms-playwright");
  return [...(env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH !== "0" ? [env.PLAYWRIGHT_BROWSERS_PATH] : []), parDefaut];
}

const SOUS_DOSSIERS: Record<string, string[]> = {
  darwin: ["chrome-headless-shell-mac-arm64", "chrome-headless-shell-mac-x64"],
  linux: ["chrome-headless-shell-linux64", "chrome-headless-shell-linux-arm64"],
  win32: ["chrome-headless-shell-win64", "chrome-headless-shell-win32"],
};

/** Le chrome-headless-shell de Playwright le plus récent, ou null. */
export function chercherShellPlaywright(env: Env = process.env, plateforme: string = process.platform, maison: string = homedir(), arch: string = process.arch): string | null {
  const nom = plateforme === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";
  const sous = [...(SOUS_DOSSIERS[plateforme] ?? [])].sort((a, b) => Number(b.includes(arch === "arm64" ? "arm64" : "x64")) - Number(a.includes(arch === "arm64" ? "arm64" : "x64")));
  for (const dossier of dossiersPlaywright(env, plateforme, maison)) {
    if (!existsSync(dossier)) continue;
    const revisions = readdirSync(dossier).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const r of revisions) for (const s of sous) {
      const chemin = join(dossier, r, s, nom);
      if (existsSync(chemin)) return chemin;
    }
  }
  return null;
}

/** Commande de contournement à proposer quand le Chrome de rendu bloque. */
export const contournementChrome = (playwright: string | null) =>
  playwright ? `export MS_CHROME=${playwright}` : "bunx playwright install chromium-headless-shell, puis MS_CHROME=<chemin du chrome-headless-shell>";

export type ChoixChrome = { chemin: string | null; note?: string; bloque?: true };

/**
 * Chrome à passer à Remotion (`chemin` null : le sien, inchangé). MS_CHROME posé : pris sans essai. Le Chrome de
 * Remotion bloque : celui de Playwright s'il répond, avec une ligne pour le journal ; sinon ErreurChrome.
 * `dejaBloque` : vu bloqué par un travail récent, le secours est essayé d'abord (sans repayer les 5 s).
 */
export async function choisirChromeDuRendu(o: {
  msChrome?: string; chromeRemotion: string | null; dejaBloque?: boolean; sonder?: (chemin: string) => Promise<Sonde>; playwright?: () => string | null;
}): Promise<ChoixChrome> {
  if (o.msChrome) return { chemin: o.msChrome };
  if (!o.chromeRemotion) return { chemin: null };
  const sonder = o.sonder ?? ((c: string) => sonderChrome(c));
  const secours = o.playwright ?? (() => chercherShellPlaywright());
  if (o.dejaBloque) {
    const pw = secours();
    if (pw && (await sonder(pw)).ok) return { chemin: pw, bloque: true };
  }
  const r = await sonder(o.chromeRemotion);
  if (r.ok) return { chemin: null };
  const pw = secours();
  if (pw) {
    const r2 = await sonder(pw);
    if (r2.ok) return { chemin: pw, bloque: true, note: `Chrome de Remotion sans réponse (${r.raison}) : rendu avec le chrome-headless-shell de Playwright, ${pw}` };
  }
  const quoi = pw ? `ni celui de Playwright (${pw}). Contournement : MS_CHROME=<chemin d'un autre chrome-headless-shell>, ou redémarrer la machine`
    : `et aucun chrome-headless-shell de Playwright n'est installé. Contournement : ${contournementChrome(null)}`;
  throw new ErreurChrome(`le Chrome de rendu ne répond pas (${o.chromeRemotion} : ${r.raison}), ${quoi}`);
}

// Chrome bloqué gardé une semaine dans preferences.json (audit du 25/12) : chaque travail est un processus neuf et
// repayait l'essai de 5 s. Le secours n'est pas écrit, il est recherché à chaque fois.
const MEMOIRE_MS = 7 * 86_400_000;

/** `chemin` a-t-il été vu bloqué récemment, sans avoir changé depuis ? */
export function chromeRetenu(chemin: string, maintenant = Date.now()): boolean {
  const b = preferencesDuDisque().chromeBloque;
  if (!b || b.chemin !== chemin || maintenant - b.vu > MEMOIRE_MS) return false;
  try { const s = statSync(chemin); return s.size === b.taille && s.mtimeMs === b.date; } catch { return false; }
}

/** Garde le constat, ou l'efface quand ce Chrome répond de nouveau. Un disque plein n'empêche pas le rendu. */
export function retenirChrome(chemin: string, bloque: boolean, maintenant = Date.now()): void {
  try {
    if (!bloque) { if (preferencesDuDisque().chromeBloque) ecrirePreferences({ chromeBloque: null }); return; }
    const s = statSync(chemin);
    ecrirePreferences({ chromeBloque: { chemin, taille: s.size, date: s.mtimeMs, vu: maintenant } });
  } catch { /* on repaiera l'essai */ }
}

// Une sonde par processus : le premier rendu ou contrôle paie l'essai (moins d'une seconde quand Chrome répond).
let choix: Promise<ChoixChrome> | null = null;
let bascule: string | null = null;

/** Chrome choisi par la sonde quand celui de Remotion bloque (null sinon). Lu par chromeDuRendu. */
export const chromeDeBascule = () => bascule;

/** À attendre avant d'ouvrir le Chrome de Remotion. Écrit la bascule au journal une fois par processus. */
export async function preparerChromeDuRendu(): Promise<void> {
  // MS_CHROME_AUTO : Chrome posé par l'app, pas par l'utilisateur ; il est essayé comme celui de Remotion.
  const pose = process.env.MS_CHROME;
  if (pose && process.env.MS_CHROME_AUTO !== "1") return;
  if (!choix) {
    choix = (async () => {
      const { TRAVAIL, RACINE } = await import("../chemins");
      const { trouverChrome } = await import("../installer");
      let remotion = pose || (trouverChrome(TRAVAIL ?? RACINE) ?? trouverChrome(process.cwd()));
      if (!remotion) {
        // Pas encore téléchargé : Remotion le ferait à l'ouverture ; on le fait ici pour pouvoir l'essayer.
        await (await import("@remotion/renderer")).ensureBrowser();
        remotion = trouverChrome(TRAVAIL ?? RACINE) ?? trouverChrome(process.cwd());
      }
      const dejaBloque = !!remotion && chromeRetenu(remotion);
      const c = await choisirChromeDuRendu({ chromeRemotion: remotion, dejaBloque });
      // Le constat gardé n'est pas rajeuni tant qu'il sert : au bout d'une semaine, le Chrome de Remotion est réessayé.
      if (remotion && !(dejaBloque && c.bloque)) retenirChrome(remotion, !!c.bloque);
      if (c.note) console.log(c.note);
      bascule = c.chemin;
      return c;
    })();
    choix.catch(() => { choix = null; }); // une erreur n'est pas mémorisée : la prochaine tentative réessaie
  }
  await choix;
}

/** Le Chrome à lancer après `preparerChromeDuRendu` : la bascule, MS_CHROME, ou celui de Remotion. */
export async function chromeUtilisable(): Promise<string | null> {
  if (bascule || process.env.MS_CHROME) return bascule || process.env.MS_CHROME!;
  const { TRAVAIL, RACINE } = await import("../chemins");
  const { trouverChrome } = await import("../installer");
  return trouverChrome(TRAVAIL ?? RACINE) ?? trouverChrome(process.cwd());
}
