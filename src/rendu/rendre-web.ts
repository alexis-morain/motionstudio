// Rendu d'un dossier de film par le moteur web (lot W2, option `--moteur web` de `ms rendre` et du MCP) : la page de
// rendu (ui/rendu/, la même composition et le même code de page que le studio web) tourne dans un Chrome piloté par
// Playwright ; un serveur local sur la boucle lui sert le dossier du film et les bruitages, et reçoit le MP4. Son mis
// au niveau et couleur corrigée dans la page ; ici, les mêmes contrôles et fichiers annexes que le rendu serveur
// (src/rendu/rendre.ts), qui reste le moteur par défaut (décision W-9 du 8/12).
import { creditsFilm } from "../film/credits";
import { langueDuFilm } from "../voix/langue-film";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { chromium, webkit, type Browser } from "playwright";
import { controlerRendu } from "../controle";
import { DOSSIER_BRUITAGES } from "../bruitages";
import { cheminDansLeFilm } from "../film/preparation";
import { dureeFilmImages, FPS } from "../film/schema";
import type { BilanPage, DemandeRendu } from "../web/page-rendu";
import { TELEMETRIE_REMOTION } from "../web/protocole-rendu";
import { avecDelai, commandeTuer, fermerBorne, ouvrirAvecReprise } from "./navigateur-borne";
export { TELEMETRIE_REMOTION };
import { fichiersManquants, preparerFilm } from "./preparer";
import { dimensionsRendues, type Qualite } from "./qualite";
import { ecrireSousTitres, ficheForfait, planche, sonder, vignette } from "./rendre";
import { ErreurForfait, regleDuRendu, type RegleRendu } from "../forfait/moteur";
import { espaceBrut } from "./brut";
import type { ContexteForfait } from "../forfait/decision";
import { controlerSon, mesurer } from "./son";
import { RACINE } from "../chemins";

export const PAGE_RENDU = join(RACINE, "ui/rendu");
const DIST = join(PAGE_RENDU, "dist");

// Construit la page de rendu si une source (ui/rendu, src) est plus récente que la version construite (4 à 5 s).
function plusRecent(dossier: string): number {
  let t = 0;
  for (const f of readdirSync(dossier, { recursive: true }) as string[]) {
    if (f.startsWith("dist") || f.includes("node_modules")) continue;
    t = Math.max(t, statSync(join(dossier, f)).mtimeMs);
  }
  return t;
}
export function construirePageRendu(forcer = false) {
  // App de bureau (lot 0.3) : page construite à l'empaquetage, sources non livrées.
  if (!existsSync(join(PAGE_RENDU, "main.ts"))) return;
  const index = join(DIST, "index.html");
  if (!forcer && existsSync(index) && statSync(index).mtimeMs >= Math.max(plusRecent(PAGE_RENDU), plusRecent(join(RACINE, "src")))) return;
  const r = Bun.spawnSync([join(RACINE, "node_modules/.bin", process.platform === "win32" ? "vite.exe" : "vite"), "build", "--config", join(PAGE_RENDU, "vite.config.ts")], { cwd: RACINE, stdout: "pipe", stderr: "pipe", env: { ...process.env } });
  if (r.exitCode !== 0) throw new Error(`construction de la page de rendu impossible :\n${r.stderr.toString().slice(-2000)}`);
}

// Fichier servi sous une racine : chemin relatif, dans la racine, existant ; sinon null (404).
export function fichierServi(racine: string, relatif: string): string | null {
  let c: string;
  try { c = decodeURIComponent(relatif); } catch { return null; }
  if (!cheminDansLeFilm(c)) return null;
  const base = resolve(racine), absolu = resolve(base, c);
  if (!absolu.startsWith(base + sep) || !existsSync(absolu) || !statSync(absolu).isFile()) return null;
  return absolu;
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm" };
// CSP de la page : rien hors du serveur local (les scènes libres y sont compilées ; 'unsafe-eval' pour leur
// compilation et le WASM des encodeurs, fermé ensuite par le film, comme dans le rendu serveur).
// `sandbox` sans allow-popups : aucune nouvelle fenêtre, ni de la page ni d'une iframe qu'une scène y crée (Chrome
// sans fenêtre de Playwright ne tient pas --block-new-web-contents, vu le 8/12). Seule sortie permise : l'événement d'usage de la licence Remotion (renderMediaOnWeb l'envoie à chaque rendu, plan
// 11.9), à cette adresse exacte.
export const CSP_PAGE = "default-src 'self'; script-src 'self' 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob: data: " + TELEMETRIE_REMOTION + "; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-same-origin";

// Jetons du serveur local (quatrième retour du checker), tirés ici, jamais dans l'adresse ni le DOM de la page :
// - `cookie` : témoin HttpOnly (illisible par le script de la page, donc par une scène) exigé sur TOUTES les routes ;
//   posé par Playwright avant la navigation (Safari : une seule fois par /entree) ; un autre programme de la machine
//   n'atteint rien ;
// - `envoi` : exigé par /sortie, /bilan, /progression ; donné UNE fois (/jeton-envoi) au code de la page à son
//   chargement, avant toute scène, et gardé dans une variable du module (hors des globaux) ;
// - `reference` : exigé par /filigrane ; donné une fois (/jeton-reference) à la page neuve qui dessine la référence,
//   dans un autre navigateur, fermé avant que la page des scènes ne s'ouvre.
// Ce qui compte pour la sécurité du filigrane ne vient plus de la page des scènes : l'incrustation et le contrôle
// sont faits côté Bun (ffmpeg) sur le MP4 reçu ; le reste protège contre les autres programmes de la machine.
export type ServeurRendu = { url: string; sortie: Promise<Uint8Array>; bilan: Promise<BilanPage>; progression: (f: (p: number) => void) => void; arreter: () => void;
  cookie: string; reference: Promise<Uint8Array> };
export const NOM_TEMOIN = "ms_rendu";
const tirer = () => [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join("");
// Comparaison à temps constant (le jeton ne se devine pas caractère par caractère).
const egal = (a: string | null, b: string) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export function servirRendu(dossier: string, o: { dist?: string; bruitages?: string } = {}): ServeurRendu {
  let recevoir!: (b: Uint8Array) => void;
  const sortie = new Promise<Uint8Array>((r) => { recevoir = r; });
  let recevoirBilan!: (b: BilanPage) => void;
  const bilan = new Promise<BilanPage>((r) => { recevoirBilan = r; });
  let suivi: (p: number) => void = () => {};
  const cookie = tirer(), envoi = tirer(), jetonReference = tirer();
  let envoiDonne = false, referenceDonnee = false, referenceRecue = false, sortieRecue = false, entreeFaite = false;
  let recevoirReference!: (b: Uint8Array) => void, refuserReference!: (e: Error) => void;
  const reference = new Promise<Uint8Array>((ok, ko) => { recevoirReference = ok; refuserReference = ko; });
  reference.catch(() => {});
  const refus = () => new Response("refusé", { status: 403 });
  const serveur = Bun.serve({
    hostname: "127.0.0.1", port: 0, maxRequestBodySize: 4 * 1024 ** 3, idleTimeout: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const p = url.pathname;
      // Safari (sans Playwright) : l'adresse ouverte porte le témoin une seule fois, il est posé puis l'adresse change.
      if (p === "/entree") {
        if (entreeFaite || !egal(url.searchParams.get("c"), cookie)) return refus();
        entreeFaite = true;
        url.searchParams.delete("c");
        return new Response(null, { status: 303, headers: { location: `/${url.search}`, "set-cookie": `${NOM_TEMOIN}=${cookie}; HttpOnly; SameSite=Strict; Path=/` } });
      }
      const temoin = /(?:^|;\s*)ms_rendu=([0-9a-f]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? null;
      if (!egal(temoin, cookie)) return refus();
      if (req.method === "GET" && p === "/jeton-envoi") { if (envoiDonne) return refus(); envoiDonne = true; return new Response(envoi); }
      if (req.method === "GET" && p === "/jeton-reference") { if (referenceDonnee) return refus(); referenceDonnee = true; return new Response(jetonReference); }
      if (req.method === "POST") {
        const jeton = url.searchParams.get("jeton");
        if (p === "/filigrane") {
          if (referenceRecue || !egal(jeton, jetonReference)) return refus();
          referenceRecue = true;
          const erreur = url.searchParams.get("erreur");
          if (erreur) refuserReference(new Error(erreur)); else recevoirReference(new Uint8Array(await req.arrayBuffer()));
          return new Response("ok");
        }
        if (!egal(jeton, envoi)) return refus();
        if (p === "/sortie") { if (sortieRecue) return refus(); sortieRecue = true; recevoir(new Uint8Array(await req.arrayBuffer())); return new Response("ok"); }
        if (p === "/bilan") { recevoirBilan(await req.json()); return new Response("ok"); }
        if (p === "/progression") { suivi(Number(url.searchParams.get("p"))); return new Response("ok"); }
        return new Response("introuvable", { status: 404 });
      }
      if (req.method !== "GET") return new Response("méthode refusée", { status: 405 });
      const [racine, reste] = p.startsWith("/film/") ? [dossier, p.slice(6)] : p.startsWith("/bruitages/") ? [o.bruitages ?? DOSSIER_BRUITAGES, p.slice(11)]
        : [o.dist ?? DIST, p === "/" ? "index.html" : p.slice(1)];
      const f = fichierServi(racine, reste);
      if (!f) return new Response("introuvable", { status: 404 });
      const enTetes: Record<string, string> = { "content-type": TYPES[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" };
      if (extname(f) === ".html") enTetes["content-security-policy"] = CSP_PAGE;
      return new Response(Bun.file(f), { headers: enTetes });
    },
  });
  return { url: `http://127.0.0.1:${serveur.port}`, sortie, bilan, progression: (f) => { suivi = f; }, arreter: () => serveur.stop(true), cookie, reference };
}

/** Contexte Playwright qui porte le témoin du serveur local (HttpOnly : la page ne peut pas le lire). */
async function contexteAvecTemoin(n: Browser, serveur: ServeurRendu) {
  const c = await n.newContext();
  await c.addCookies([{ name: NOM_TEMOIN, value: serveur.cookie, url: serveur.url, httpOnly: true, sameSite: "Strict" }]);
  return c;
}

// safari : le vrai Safari, ouvert par `open` sur la page en mode automatique (il ne se pilote pas sans
// `sudo safaridriver --enable`) ; Mac seulement. electron : une fenêtre cachée de l'app de bureau (lot 0.3), ouverte
// par son processus principal sur la même page en mode automatique.
export type Navigateur = "chrome" | "chromium" | "webkit" | "safari" | "electron";
export const lireNavigateur = (v: unknown): Navigateur => {
  const n = String(v ?? "chrome");
  if (!["chrome", "chromium", "webkit", "safari", "electron"].includes(n)) throw new Error(`navigateur « ${n} » : chrome, chromium, webkit, safari ou electron`);
  return n as Navigateur;
};

// Navigateur marqué d'un identifiant à lui sur sa ligne de commande (`--ms-rendu=…`, ignoré par Chrome) : quand sa
// fermeture ne rend pas la main, son processus est tué par cette marque (fermeture bornée, src/rendu/navigateur-borne.ts).
// Pas de launchServer : sous Bun, la connexion WebSocket de Playwright n'aboutit pas (vu le 9/12).
type NavigateurLance = { navigateur: Browser; fermer: () => Promise<"fermé" | "tué"> };
async function lancer(n: Navigateur): Promise<NavigateurLance> {
  const marque = `--ms-rendu=${crypto.randomUUID()}`;
  const tuer = async () => { Bun.spawnSync(commandeTuer(marque)); };
  // Accélération graphique : sans elle, la 3D CSS et l'encodage coûtent bien plus (même réglage que l'essai W0).
  // --block-new-web-contents : aucune nouvelle fenêtre, même depuis une iframe neuve (comme le rendu serveur, lot 0.4).
  const navigateur = n === "webkit" ? await webkit.launch({ timeout: 30_000 })
    : await chromium.launch({ ...(n === "chrome" ? { channel: "chrome" } : {}), timeout: 30_000, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--block-new-web-contents", marque] });
  return { navigateur, fermer: () => fermerBorne({ fermer: () => navigateur.close(), tuer }) };
}

// Rend le film dans la page et rend le fichier reçu, sans rien écrire dans le dossier (le test et `rendreParLeWeb`).
// Chrome et WebKit pilotés : chaque essai a son serveur local (témoin et jetons à usage unique) et son navigateur neuf.
export async function rendreDansLaPage(dossier: string, o: { qualite?: Qualite; navigateur?: Navigateur; conteneur?: "mp4" | "webm"; captureHtml?: boolean; transparent?: boolean; filigrane?: boolean; onProgress?: (p: number) => void; delaiSecondes?: number } = {}):
  Promise<{ bilan: BilanPage; fichier: Uint8Array | null; console: string[]; reference?: Uint8Array | null }> {
  construirePageRendu();
  const consoleNav: string[] = [];
  // Référence du filigrane d'abord, par une page neuve sans scène (Safari : WebKit de Playwright pour la dessiner).
  let reference: Uint8Array | null = null;
  if (o.filigrane && o.navigateur !== "electron") reference = await referenceDansUnNavigateur(dossier, o, consoleNav);
  if (o.navigateur === "safari" || o.navigateur === "electron") {
    const serveur = servirRendu(dossier);
    if (o.onProgress) serveur.progression(o.onProgress);
    if (o.filigrane && o.navigateur === "electron") {
      // App de bureau : une autre fenêtre cachée de l'app, dans sa propre session, ouvre la page de référence.
      try {
        await ouvrirDansLApp(serveur, { qualite: o.qualite, mode: "reference" });
        reference = await avecDelai(serveur.reference, 60_000, "image de référence du filigrane");
      } catch (e) { serveur.arreter(); throw e; }
    }
    if (o.navigateur === "safari") return { ...(await rendreDansSafari(serveur, o)), reference };
    return { ...(await rendreDansLApp(serveur, o)), reference };
  }
  const delai = (o.delaiSecondes ?? 600) * 1000;
  // Une page qui ne répond plus pendant le rendu (vu le 9/12 : 6 rendus piégés sur 100 à la suite, page figée, ses propres
  // minuteurs d'arrêt ne partent plus) ne donne pas de verdict : le rendu est refait une fois avec un Chrome neuf.
  let r = await rendreUneFois(dossier, o, delai, consoleNav);
  if (r === "muette") {
    consoleNav.push(`page de rendu figée pendant le rendu (pas de réponse en ${delai / 1000} s), nouvel essai avec un navigateur neuf`);
    r = await rendreUneFois(dossier, o, delai, consoleNav);
  }
  if (r === "muette") r = { bilan: { ok: false, erreur: `rendu dans la page : pas de réponse en ${delai / 1000} s, deux fois (page figée)`, agent: "" }, fichier: null };
  return { ...r, console: consoleNav, reference };
}

// Image de référence du filigrane, par une page de rendu neuve sans scène : serveur et navigateur à elle, bornés,
// reprise une fois avec un navigateur neuf.
async function referenceDansUnNavigateur(dossier: string, o: { qualite?: Qualite; navigateur?: Navigateur }, consoleNav: string[]): Promise<Uint8Array> {
  return ouvrirAvecReprise(async () => {
    const serveur = servirRendu(dossier);
    let lance: NavigateurLance | null = null;
    try {
      lance = await lancer(o.navigateur === "safari" ? "webkit" : o.navigateur ?? "chrome");
      const p = await (await contexteAvecTemoin(lance.navigateur, serveur)).newPage();
      await p.goto(`${serveur.url}/?reference=1&qualite=${o.qualite ?? "1080p"}`, { waitUntil: "load", timeout: 30_000 });
      return await avecDelai(serveur.reference, 60_000, "image de référence du filigrane");
    } finally {
      await lance?.fermer();
      serveur.arreter();
    }
  }, (raison) => consoleNav.push(`page de référence du filigrane sans réponse, nouvel essai avec un navigateur neuf : ${raison}`));
}

// Un essai : serveur local et navigateur neufs (page prête, une reprise), rendu borné à `delai`, puis tout est fermé
// (navigateur : fermeture bornée) quoi qu'il arrive. « muette » : la page n'a pas rendu la main dans le délai.
async function rendreUneFois(dossier: string, o: { navigateur?: Navigateur; qualite?: Qualite; conteneur?: "mp4" | "webm"; captureHtml?: boolean; transparent?: boolean; filigrane?: boolean; onProgress?: (p: number) => void },
  delai: number, consoleNav: string[]): Promise<{ bilan: BilanPage; fichier: Uint8Array | null } | "muette"> {
  let lance: NavigateurLance | null = null;
  let serveur: ServeurRendu | null = null;
  try {
    // Page de rendu prête (msRendu), avant tout rendu : un Chrome muet est remplacé une fois par un neuf (et son serveur).
    const ouvert = await ouvrirAvecReprise(async () => {
      const s = servirRendu(dossier);
      if (o.onProgress) s.progression(o.onProgress);
      try {
        const l = await lancer(o.navigateur ?? "chrome");
        try { return { s, l, page: await ouvrirPageRendu(l.navigateur, s, consoleNav) }; } catch (e) { await l.fermer(); throw e; }
      } catch (e) { s.arreter(); throw e; }
    }, (raison) => consoleNav.push(`page de rendu muette, nouvel essai avec un navigateur neuf : ${raison}`));
    serveur = ouvert.s;
    lance = ouvert.l;
    const page = ouvert.page;
    const demande: DemandeRendu = { film: `${serveur.url}/film`, bruitages: `${serveur.url}/bruitages`, sortie: `${serveur.url}/sortie`,
      progression: o.onProgress ? `${serveur.url}/progression` : undefined, qualite: o.qualite, conteneur: o.conteneur, captureHtml: o.captureHtml, transparent: o.transparent, durcir: o.filigrane };
    // page.evaluate n'a pas de délai à lui : borné ici.
    page.setDefaultTimeout(delai);
    let bilan: BilanPage;
    try {
      bilan = await avecDelai(page.evaluate((d) => (window as unknown as { msRendu: { rendre: (d: DemandeRendu) => Promise<BilanPage> } }).msRendu.rendre(d), demande), delai, "rendu dans la page");
    } catch (e) {
      if (!/pas de réponse en/.test(String((e as Error)?.message))) return { bilan: { ok: false, erreur: String((e as Error)?.message ?? e).slice(0, 2000), agent: "" }, fichier: null };
      // Diagnostic : la page répond-elle encore à une évaluation simple ?
      const sonde = await avecDelai(page.evaluate(() => document.readyState), 5000, "sonde").then((x) => `page encore vivante (${x})`, () => "page figée (aucune évaluation)");
      consoleNav.push(`rendu sans réponse en ${delai / 1000} s : ${sonde}`);
      return "muette";
    }
    // Le fichier part avant le bilan : déjà reçu quand le rendu a réussi.
    const fichier = bilan.ok ? await avecDelai(serveur.sortie, 60_000, "film envoyé par la page") : null;
    return { bilan, fichier };
  } finally {
    await lance?.fermer();
    serveur?.arreter();
  }
}

// Page de rendu ouverte et prête (window.msRendu), avec le témoin du serveur ; requêtes limitées au serveur local.
async function ouvrirPageRendu(navigateur: Browser, serveur: ServeurRendu, consoleNav: string[]) {
  const page = await (await contexteAvecTemoin(navigateur, serveur)).newPage();
  // MS_JOURNAL_PAGE=1 : console de la page recopiée au fil de l'eau (diagnostic d'un rendu qui ne finit pas).
  page.on("console", (m) => {
    if (process.env.MS_JOURNAL_PAGE === "1") console.error(`[page] ${m.type()}: ${m.text().slice(0, 300)}`);
    if (m.type() === "error" || m.type() === "warning") consoleNav.push(`${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) => consoleNav.push(`pageerror: ${String(e).slice(0, 300)}`));
  // Rien ne sort du serveur local : toute autre requête est refusée et notée.
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith(serveur.url + "/") || u === TELEMETRIE_REMOTION) return r.continue();
    consoleNav.push(`requête refusée : ${u.slice(0, 200)}`);
    return r.abort("blockedbyclient");
  });
  await page.goto(`${serveur.url}/`, { waitUntil: "load", timeout: 30_000 });
  // Sondage par minuteur, pas par requestAnimationFrame (le défaut) : une page qui ne peint plus reste lisible.
  await page.waitForFunction(() => !!(window as unknown as { msRendu?: unknown }).msRendu, undefined, { polling: 100, timeout: 20_000 });
  return page;
}

// Fenêtre de l'app de bureau : le processus principal ouvre la page ; le bilan et le film reviennent au serveur.
// Demande à l'app d'ouvrir une page du serveur local dans une fenêtre cachée, avec le témoin du serveur (lot 1.3).
async function ouvrirDansLApp(serveur: ServeurRendu, o: { qualite?: Qualite; mode: "auto" | "reference"; durcir?: boolean }) {
  const { demandeFenetre } = await import("./choix-moteur");
  const d = demandeFenetre(process.env, serveur.url, o.qualite ?? "1080p", { temoin: serveur.cookie, mode: o.mode, durcir: o.durcir });
  const reponse = await fetch(d.url, d.init);
  if (!reponse.ok) throw new Error(`l'app n'ouvre pas la fenêtre de rendu (${reponse.status}) : ${(await reponse.text()).slice(0, 200)}`);
}

async function rendreDansLApp(serveur: ServeurRendu, o: { qualite?: Qualite; filigrane?: boolean; delaiSecondes?: number }) {
  try {
    await ouvrirDansLApp(serveur, { qualite: o.qualite, mode: "auto", durcir: o.filigrane });
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const delai = new Promise<never>((_, rej) => { minuteur = setTimeout(() => rej(new Error("la fenêtre de rendu n'a pas fini dans le délai")), (o.delaiSecondes ?? 900) * 1000); });
    const bilan = await Promise.race([serveur.bilan, delai]).finally(() => clearTimeout(minuteur));
    const fichier = bilan.ok ? await serveur.sortie : null;
    return { bilan, fichier, console: [] as string[] };
  } finally {
    serveur.arreter();
  }
}

async function rendreDansSafari(serveur: ServeurRendu, o: { qualite?: Qualite; filigrane?: boolean; delaiSecondes?: number }) {
  try {
    const ouvert = Bun.spawnSync(["open", "-g", "-a", "Safari", `${serveur.url}/entree?c=${serveur.cookie}&auto=1&qualite=${o.qualite ?? "1080p"}${o.filigrane ? "&durcir=1" : ""}`]);
    if (ouvert.exitCode !== 0) throw new Error("Safari ne s'ouvre pas (Mac seulement)");
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const delai = new Promise<never>((_, rej) => { minuteur = setTimeout(() => rej(new Error("Safari n'a pas rendu dans le délai")), (o.delaiSecondes ?? 600) * 1000); });
    const bilan = await Promise.race([serveur.bilan, delai]).finally(() => clearTimeout(minuteur));
    const fichier = bilan.ok ? await serveur.sortie : null;
    return { bilan, fichier, console: [] as string[] };
  } finally {
    serveur.arreter();
  }
}

// `ms rendre --moteur web` : même entrée et mêmes fichiers de sortie que rendreFilm (film.mp4, rendu.json, planche,
// vignette, sous-titres, version archivée). Le contrôle de mise en page n'est pas fait par ce moteur (`ms lint`).
export async function rendreParLeWeb(dossier: string, o: { qualite?: Qualite; navigateur?: Navigateur; captureHtml?: boolean; forfait?: ContexteForfait } = {}): Promise<boolean> {
  const demandee = o.qualite ?? "1080p";
  const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
  if (brut.scenes?.some((s: { voix?: { texte?: string } }) => s.voix?.texte)) {
    const { voixDuFilm } = await import("../voix/voix");
    const { synthetisees } = await voixDuFilm(dossier);
    if (synthetisees) console.log(`  voix : ${synthetisees} synthétisée(s)`);
  }
  const { film: props, ajustements } = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")));
  const manquants = fichiersManquants(props, dossier);
  if (manquants.length) throw new Error(`rendu impossible : ${manquants.join(" ; ")}`);
  if (ajustements.length) {
    const { storyboardMarkdown } = await import("../storyboard/generer");
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(props, null, 2));
    writeFileSync(join(dossier, "STORYBOARD.md"), storyboardMarkdown(props, ajustements));
    for (const a of ajustements) console.log(`  ${a}`);
  }
  // Forfait (lot 1.3) : même règle que le rendu serveur (src/forfait/moteur.ts).
  let regle: RegleRendu;
  try { regle = await regleDuRendu(props, demandee, { captureHtml: o.captureHtml, contexte: o.forfait }); } catch (e) {
    if (!(e instanceof ErreurForfait)) throw e;
    writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, moteur: "web", format: props.format, qualite: demandee, problemes: e.refus, miseEnPage: [] }, null, 2));
    console.log(`ÉCHEC : ${e.message}`);
    return false;
  }
  const qualite = regle.qualite;
  for (const n of regle.notes) console.log(`  ${n}`);
  if (regle.filigrane) console.log(`  filigrane : ${regle.raison}`);
  const debut = performance.now();
  let palier = -1;
  const { bilan, fichier, console: journal, reference: imageFiligrane } = await rendreDansLaPage(dossier, {
    qualite, navigateur: o.navigateur, captureHtml: o.captureHtml, filigrane: regle.filigrane,
    onProgress: (p) => { const k = Math.floor(p / 25); if (k > palier) { palier = k; console.log(`  rendu ${k * 25} %`); } },
  });
  const sortie = join(dossier, "film.mp4");
  if (!bilan.ok || !fichier) {
    const problemes = [`rendu web : ${bilan.erreur ?? "aucun fichier reçu"}`, ...journal.filter((l) => l.startsWith("requête refusée")).slice(0, 5)];
    writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, moteur: "web", format: props.format, qualite, problemes, miseEnPage: [] }, null, 2));
    console.log(`ÉCHEC : ${problemes.join(" ; ")}`);
    return false;
  }
  mkdirSync(dossier, { recursive: true });
  if (!regle.filigrane) {
    writeFileSync(join(dossier, "film.web.mp4"), fichier);
    renameSync(join(dossier, "film.web.mp4"), sortie);
  } else {
    // Forfait gratuit (quatrième et cinquième retours du checker) : le MP4 reçu, sans filigrane, reste hors du dossier
    // du film (src/rendu/brut.ts). Bun vérifie ses dimensions, y incruste le filigrane par ffmpeg à partir de l'image
    // dessinée par une page neuve sans scène (Figtree embarquée), le contrôle sur le film final (une image par seconde
    // et des positions tirées ici), et seulement alors le livre sous film.mp4. Échec : rien n'est livré.
    const { controlerFiligrane, incrusterFiligrane } = await import("./filigrane");
    const espace = espaceBrut();
    let defaut: string | null = "filigrane du forfait gratuit : image de référence absente : film refusé";
    try {
      const cible = espace.chemin("film.mp4");
      if (imageFiligrane) {
        try {
          writeFileSync(cible, fichier);
          const png = espace.chemin("filigrane.png");
          writeFileSync(png, imageFiligrane);
          const attendu = dimensionsRendues(props.format, qualite), vu = sonder(cible);
          if (!vu || vu.largeur !== attendu.largeur || vu.hauteur !== attendu.hauteur) {
            defaut = `filigrane : film reçu de ${vu ? `${vu.largeur}x${vu.hauteur}` : "taille illisible"} au lieu de ${attendu.largeur}x${attendu.hauteur} : film refusé`;
          } else {
            incrusterFiligrane(cible, png);
            defaut = controlerFiligrane(cible, png);
          }
        } catch (e) { defaut = `filigrane impossible : ${String((e as Error).message).slice(0, 300)}`; }
      }
      if (!defaut) espace.livrer(cible, sortie);
    } finally {
      espace.nettoyer();
    }
    if (defaut) {
      writeFileSync(join(dossier, "rendu.json"), JSON.stringify({ sortie: null, moteur: "web", format: props.format, qualite, problemes: [defaut], miseEnPage: [], forfait: ficheForfait(regle) }, null, 2));
      console.log(`ÉCHEC : ${defaut}`);
      return false;
    }
    console.log("  filigrane incrusté et contrôlé");
  }
  // Nombre d'images attendu : celui du storyboard, compté ici (le bilan vient de la page des scènes).
  const images = dureeFilmImages(props);
  const problemes = controlerRendu(sonder(sortie), { images, ...dimensionsRendues(props.format, qualite) });
  let son = null;
  if (props.musique || props.scenes.some((s) => s.voix?.fichier) || props.bruitages) {
    son = mesurer(sortie);
    problemes.push(...(son ? controlerSon(son) : ["son illisible"]));
    // CREDITS.txt : crédit de la musique (CC BY) et de la voix gratuite française (siwis, CC BY, lot 0.6).
    const credits = creditsFilm({ musique: props.musique, voixOff: props.voixOff, langue: langueDuFilm(dossier) });
    if (credits) writeFileSync(join(dossier, "CREDITS.txt"), credits);
  }
  if (props.sousTitres) ecrireSousTitres(props, dossier);
  planche(sortie, props, join(dossier, "planche.png"));
  vignette(sortie, props, join(dossier, "vignette.jpg"));
  // Contrôle de mise en page fait par la sonde pendant le rendu (finitions web) : avertissement, lint.json à jour.
  const { lireLigneLint } = await import("../film/lint-lecture");
  const { rassemblerMesures, messagesLint } = await import("../film/lint-commun");
  const { controlesParScene } = await import("../film/mise-en-page");
  const mesures = Array.isArray(bilan.lint) ? bilan.lint.map(lireLigneLint).filter((m) => !!m) : null;
  const lint = mesures ? rassemblerMesures(mesures as NonNullable<ReturnType<typeof lireLigneLint>>[], controlesParScene(props)) : null;
  if (lint) (await import("./lint")).ecrireLint(dossier, props, lint);
  const miseEnPage = lint ? messagesLint(lint) : [];
  for (const m of miseEnPage) console.log(`  attention, ${m}`);
  const secondesDeCalcul = ((performance.now() - debut) / 1000).toFixed(1);
  writeFileSync(join(dossier, "rendu.json"), JSON.stringify({
    sortie, moteur: "web", captureHtml: o.captureHtml === true, navigateur: bilan.agent, format: props.format, qualite, secondesDeCalcul, images, son, sonPage: bilan.son ?? null,
    credit: props.musique?.credit ?? null, problemes, miseEnPage, ...(lint ? {} : { controleMiseEnPage: "non fait par cette page de rendu : ms lint" }),
    ...(bilan.lintIgnorees ? { lignesLintIgnorees: bilan.lintIgnorees } : {}), forfait: ficheForfait(regle),
  }, null, 2));
  console.log(problemes.length ? `ÉCHEC : ${problemes.join(" ; ")}` : `film : ${sortie} (${(images / FPS).toFixed(1)} s, moteur web, rendu en ${secondesDeCalcul} s)`);
  if (!problemes.length) console.log(`  version v${(await import("./versions")).archiverRendu(dossier)}`);
  return problemes.length === 0;
}
