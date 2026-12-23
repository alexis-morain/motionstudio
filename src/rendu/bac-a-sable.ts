// Bac à sable du rendu (lot 0.4) : une scène libre est du code écrit par Claude d'après un site ; un site piégé
// pourrait lui faire lire des fichiers, appeler l'API locale du studio ou envoyer des données dehors. Le compilateur
// filtre le texte (src/libre/compilateur.ts) ; ici, les barrières qui tiennent même si le filtre est contourné :
// 1. Politique de sécurité (CSP) posée dans la page du bundle : aucune connexion (fetch, XHR, WebSocket, EventSource),
//    images, médias et polices servis par le bundle seulement, scripts du bundle et scripts en ligne connus (par leur
//    hachage) seulement, donc aucun gestionnaire en ligne (`onerror="…"`) ni script injecté.
// 2. Chrome de rendu lancé derrière un proxy qui refuse tout (le « garde ») : seuls les ports du serveur de rendu
//    passent en direct ; navigation, ressource oubliée par la CSP, autre port local (API du studio) : refusés et notés.
//    DNS coupé hors localhost, WebRTC forcé par le proxy. Le serveur de rendu ne télécharge lui-même que ses propres
//    fichiers (mediaAutorise). Sur Windows, le pare-feu ne filtre pas un Chrome lancé par
//    l'app : ce blocage-ci vaut sur les deux systèmes.
// 3. Délai maximal par image : une boucle infinie ou un calcul sans fin devient une erreur claire.
// Toute violation est rapportée dans la console (« MS_LIBRE: ») et remonte à la boucle d'écriture et au rendu.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { FPS, TRANSITION_IMAGES } from "../film/schema";
import { PREFIXE_LIBRE } from "../libre/prefixe";
import { chromeDeBascule, preparerChromeDuRendu } from "./chrome-sonde";

// Délai maximal d'une image (s). Au-delà de l'attente des ressources de Remotion (delayRender, 30 s) : une vidéo lente
// garde son message à elle. MS_DELAI_IMAGE le change (les tests des scènes piégées le baissent).
export const DELAI_IMAGE = 60;
export const delaiImage = () => (Number(process.env.MS_DELAI_IMAGE) > 0 ? Number(process.env.MS_DELAI_IMAGE) : DELAI_IMAGE);

export function politiqueRendu(hachages: string[]): string {
  return [
    "default-src 'none'",
    // 'unsafe-eval' : le compilateur des scènes libres exécute leur code par `new Function`. Il n'ouvre aucune
    // connexion : la CSP et le garde tiennent quand même.
    `script-src 'self' 'unsafe-eval' ${hachages.map((h) => `'${h}'`).join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data: blob:",
    // 'self' : le chargeur de polices de Remotion lit le fichier par fetch sur le serveur du bundle, qui ne sert que
    // le bundle et le dossier du film ; ses téléchargements de médias passent par mediaAutorise.
    "connect-src 'self'",
    "worker-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "manifest-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

export const hacherScript = (texte: string) => `sha256-${createHash("sha256").update(texte, "utf8").digest("base64")}`;

// Pose la CSP en tête de la page du bundle (avant tout script), avec le hachage de chacun de ses scripts en ligne.
export function durcirHtml(html: string): string {
  if (html.includes('http-equiv="Content-Security-Policy"')) return html;
  const tete = html.match(/<head[^>]*>/i);
  if (!tete || tete.index === undefined) throw new Error("page du bundle sans <head> : impossible d'y poser la politique de sécurité");
  const hachages = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => hacherScript(m[1]));
  const meta = `<meta http-equiv="Content-Security-Policy" content="${politiqueRendu([...new Set(hachages)])}">`;
  const fin = tete.index + tete[0].length;
  return `${html.slice(0, fin)}\n\t\t${meta}${html.slice(fin)}`;
}

// Le bundle de Remotion est un dossier ; sa page est index.html.
export function durcirBundle(serveUrl: string): string {
  const page = join(serveUrl, "index.html");
  writeFileSync(page, durcirHtml(readFileSync(page, "utf8")));
  return serveUrl;
}

// Garde : un proxy HTTP qui refuse toute requête (403) et note sa cible. Chrome y envoie tout ce qui ne va pas au
// serveur de rendu. Socket brut (node:net), sans fetch dans le processus qui assemble (piège connu).
// `surRefus` : appelé à chaque refus (l'aperçu et le rendu arrêtent alors l'image sans attendre le délai).
export type Garde = { port: number; refusees: string[]; surRefus?: (cible: string) => void; fermer: () => Promise<void> };
export async function ouvrirGarde(): Promise<Garde> {
  const refusees: string[] = [];
  const garde = {} as Garde;
  const serveur: Server = createServer((s) => {
    let tampon = "";
    s.on("data", (d) => {
      if (tampon.includes("\n")) return;
      tampon += d.toString("latin1");
      const ligne = tampon.split("\r\n")[0];
      if (!tampon.includes("\r\n")) return;
      const cible = ligne.split(" ")[1];
      if (cible) { refusees.push(cible); garde.surRefus?.(cible); }
      s.end("HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nConnection: close\r\nContent-Length: 28\r\n\r\nbloque par le bac a sable MS");
    });
    s.on("error", () => undefined);
  });
  await new Promise<void>((ok, ko) => { serveur.once("error", ko); serveur.listen(0, "127.0.0.1", () => ok()); });
  return Object.assign(garde, {
    port: (serveur.address() as { port: number }).port, refusees,
    fermer: () => new Promise<void>((ok) => serveur.close(() => ok())),
  });
}

// Options de Chrome pour Remotion : `flags` remplace les drapeaux de proxy de Remotion (« direct:// », tout en direct).
// Aucune exception de boucle locale (<-loopback>) sauf les ports du serveur de rendu : l'API du studio et tout autre
// service local sont hors d'atteinte, même par une navigation.
export function chromiumBac(garde: Pick<Garde, "port">, ports: number[], gl: "angle" | "swangle") {
  const directs = ports.flatMap((p) => [`localhost:${p}`, `127.0.0.1:${p}`, `[::1]:${p}`]);
  return {
    gl,
    flags: {
      "no-proxy-server": false,
      "proxy-server": `http://127.0.0.1:${garde.port}`,
      "proxy-bypass-list": ["<-loopback>", ...directs].join(";"),
      "force-webrtc-ip-handling-policy": "disable_non_proxied_udp",
      "host-resolver-rules": "MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1",
      // Aucune nouvelle fenêtre (window.open, lien cible _blank), même depuis une iframe neuve : un popup lirait son
      // « opener », la page de rendu.
      "block-new-web-contents": true,
    } as Record<string, string | boolean>,
  };
}

// Médias que le serveur de rendu télécharge lui-même, côté Node, hors de Chrome et du garde (audio, `/proxy?src=` des
// vidéos) : seuls les données en ligne et ce serveur-ci passent. Sinon une scène ferait sortir des données par
// `<OffthreadVideo src="https://…">` ou `<img src="/proxy?src=https://…">`.
export function mediaAutorise(src: string, ports: number[]): boolean {
  if (src.startsWith("data:")) return true;
  let u: URL;
  try { u = new URL(src); } catch { return false; }
  if (u.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return false;
  return ports.includes(Number(u.port));
}

// À passer en `onDownload` à renderStill et renderMedia : lève une erreur (le téléchargement n'a pas lieu) et note
// la raison.
export function gardeMedias(ports: number[], erreurs: Set<string>) {
  return (src: string) => {
    if (mediaAutorise(src, ports)) return undefined;
    const raison = `média distant refusé par le bac à sable : ${src.slice(0, 200)} (seuls les fichiers du film)`;
    erreurs.add(raison);
    throw new Error(raison);
  };
}

export const glDuRendu = () => (process.env.MS_GL === "logiciel" ? ("swangle" as const) : ("angle" as const));
// Chrome du rendu serveur : celui de l'app (MS_CHROME, téléchargé au premier lancement), sinon celui que Remotion
// trouve ou télécharge depuis le dossier courant ; s'il ne répond pas, celui de Playwright (chrome-sonde.ts).
export const chromeDuRendu = () => chromeDeBascule() || process.env.MS_CHROME || null;

export const lignesBac = (refusees: string[]) =>
  [...new Set(refusees)].map((c) => `requête réseau bloquée par le bac à sable : ${c} (aucune connexion sortante pendant le rendu)`);

export function avecDelaiImage<T>(promesse: Promise<T>, secondes: number, quoi: string): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout>;
  const delai = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error(`${quoi} n'a pas fini en ${secondes} s : boucle infinie ou calcul trop long dans la scène`)), secondes * 1000);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuteur));
}

// Numéro (1…n) de la scène qui montre une image du film : chaque scène commence TRANSITION_IMAGES avant la fin de
// la précédente.
export function sceneDeLImage(f: { scenes: { duree: number }[] }, image: number, fps = FPS): number {
  let debut = 0;
  for (const [i, s] of f.scenes.entries()) {
    const fin = debut + Math.round(s.duree * fps) - TRANSITION_IMAGES;
    if (image < fin || i === f.scenes.length - 1) return i + 1;
    debut = fin;
  }
  return f.scenes.length;
}

// Ligne de console d'une scène libre (« MS_LIBRE: {"erreur": …} ») → son message ; null pour une autre ligne.
// Chrome refuse aussi un fichier local (`file://`) avant la CSP, sans événement : son message de console compte.
export function erreurLibre(texte: string): string | null {
  const local = texte.match(/Not allowed to load local resource: (\S+)/);
  if (local) return `fichier local refusé par le bac à sable : ${local[1].slice(0, 200)} (seuls les fichiers du film)`;
  const i = texte.indexOf(PREFIXE_LIBRE);
  if (i < 0) return null;
  try { return String(JSON.parse(texte.slice(i + PREFIXE_LIBRE.length)).erreur); } catch { return texte.slice(i + PREFIXE_LIBRE.length, i + 400); }
}

type Navigateur = Awaited<ReturnType<typeof import("@remotion/renderer").openBrowser>>;
export type SessionImages = {
  navigateur: Navigateur; chromiumOptions: ReturnType<typeof chromiumBac>; garde: Garde;
  // Exécute `f` avec un port réservé (et un autre si Remotion le trouve pris, 3 essais).
  avecPort: <T>(f: (port: number) => Promise<T>) => Promise<T>;
  // À passer en `onDownload` : refuse les médias distants ; `erreurs` garde les refus.
  onDownload: (src: string) => undefined; erreurs: Set<string>;
  fermer: () => Promise<void>;
};

// Chrome de rendu pour des images fixes (aperçu, contrôle de mise en page) : derrière le garde, `serveurs` ports
// réservés (un par image et par selectComposition, plus quelques-uns pour les reprises).
export async function ouvrirSessionImages(serveurs: number): Promise<SessionImages> {
  const { openBrowser } = await import("@remotion/renderer");
  const { avecPortLibre } = await import("./lint");
  await preparerChromeDuRendu();
  const garde = await ouvrirGarde();
  const ports = await reserverPorts(serveurs + 4);
  const chromiumOptions = chromiumBac(garde, ports, glDuRendu());
  let navigateur: Navigateur;
  try {
    navigateur = await openBrowser("chrome", { chromiumOptions, browserExecutable: chromeDuRendu() });
  } catch (e) {
    await garde.fermer();
    throw e;
  }
  let k = 0;
  const suivant = async () => {
    if (k >= ports.length) throw new Error(`plus de port réservé pour le rendu (${ports.length})`);
    return ports[k++];
  };
  const erreurs = new Set<string>();
  return {
    navigateur, chromiumOptions, garde, erreurs, onDownload: gardeMedias(ports, erreurs),
    avecPort: (f) => avecPortLibre(f, suivant),
    fermer: async () => {
      // Une page bloquée (boucle infinie) ne doit pas bloquer la fermeture : Chrome est tué au bout de 10 s.
      await avecDelaiImage(navigateur.close({ silent: true }), 10, "la fermeture de Chrome").catch(() => killChrome(navigateur));
      await garde.fermer();
    },
  };
}

function killChrome(navigateur: Navigateur) {
  try { (navigateur as unknown as { runner?: { proc?: { kill: (s: string) => void } } }).runner?.proc?.kill("SIGKILL"); } catch { /* déjà fermé */ }
}

// Rendu vidéo d'un film derrière le garde, avec la CSP déjà posée dans le bundle : surveille l'avancée (aucune image
// pendant delaiImage() secondes : arrêt et erreur claire), rassemble les erreurs des scènes libres et les requêtes
// refusées. `options` reçoit la composition choisie.
// Rendu arrêté par le bac à sable ; `raisons` : les erreurs des scènes libres et les requêtes refusées.
export class ErreurBac extends Error {
  constructor(message: string, readonly raisons: string[]) { super(message); }
}

type RenduOptions = Parameters<typeof import("@remotion/renderer").renderMedia>[0];
export async function rendreMediaAuBac(o: {
  serveUrl: string; inputProps: Record<string, unknown>; film: { scenes: { duree: number }[] }; delai?: number;
  options: (composition: Awaited<ReturnType<typeof import("@remotion/renderer").selectComposition>>) => Omit<RenduOptions, "serveUrl" | "composition" | "inputProps" | "chromiumOptions" | "port" | "cancelSignal">;
}) {
  const { makeCancelSignal, renderMedia, selectComposition } = await import("@remotion/renderer");
  const delai = o.delai ?? delaiImage();
  await preparerChromeDuRendu();
  const garde = await ouvrirGarde();
  const erreurs = new Set<string>();
  try {
    const [p1, p2] = await reserverPorts(2);
    const chromiumOptions = chromiumBac(garde, [p1, p2], glDuRendu());
    const composition = await selectComposition({ serveUrl: o.serveUrl, id: "film", inputProps: o.inputProps, chromiumOptions, port: p1, browserExecutable: chromeDuRendu() });
    const opts = o.options(composition);
    const { cancelSignal, cancel } = makeCancelSignal();
    let images = 0;
    let dernier = Date.now();
    let arret: string | null = null;
    // Erreur de scène ou requête refusée : le film est raté et l'image peut ne jamais finir ; arrêt 2 s plus tard.
    const minuteurs: ReturnType<typeof setTimeout>[] = [];
    const arreterBientot = (raison: string) => {
      minuteurs.push(setTimeout(() => { if (!arret) { arret = `rendu arrêté : ${raison.slice(0, 300)}`; cancel(); } }, 2000));
    };
    garde.surRefus = (cible) => arreterBientot(`requête réseau bloquée par le bac à sable (${cible})`);
    const veille = setInterval(() => {
      if (arret || Date.now() - dernier < delai * 1000) return;
      arret = `rendu arrêté : aucune image rendue depuis ${delai} s (vers l'image ${images}, scène ${sceneDeLImage(o.film, images)}) : boucle infinie ou calcul trop long dans la scène`;
      cancel();
    }, 500);
    try {
      await renderMedia({
        ...opts, serveUrl: o.serveUrl, composition, inputProps: o.inputProps, chromiumOptions, port: p2, cancelSignal, browserExecutable: chromeDuRendu(),
        onDownload: gardeMedias([p1, p2], erreurs),
        onProgress: (p) => {
          if (p.renderedFrames !== images) { images = p.renderedFrames; dernier = Date.now(); }
          opts.onProgress?.(p);
        },
        onBrowserLog: (log) => {
          const e = erreurLibre(log.text);
          if (e) { erreurs.add(e); arreterBientot(`scène libre en erreur (${e})`); }
          opts.onBrowserLog?.(log);
        },
      });
    } catch (e) {
      // Arrêt voulu, ou échec après une erreur de scène ou un refus : les raisons connues partent avec.
      const raisons = [...erreurs, ...lignesBac(garde.refusees)];
      if (arret || raisons.length) throw new ErreurBac(arret ?? `rendu arrêté : ${String((e as Error)?.message ?? e).split("\n")[0].slice(0, 300)}`, raisons);
      throw e;
    } finally {
      clearInterval(veille);
      for (const m of minuteurs) clearTimeout(m);
    }
    for (const l of lignesBac(garde.refusees)) erreurs.add(l);
    return { composition, erreurs: [...erreurs] };
  } finally {
    await garde.fermer();
  }
}

// Ports réservés pour les serveurs de rendu d'une session (un par image, voir avecPortLibre dans lint.ts) : connus
// avant le lancement de Chrome : seuls à passer en direct, et seuls permis aux téléchargements du serveur de rendu.
export async function reserverPorts(n: number): Promise<number[]> {
  const { portLibre } = await import("./lint");
  const ports: number[] = [];
  for (let i = 0; i < n; i++) ports.push(await portLibre());
  return ports;
}
