// Sécurité de la fenêtre de l'app Electron (lot 0.4, prêt à brancher au lot 0.3, qui crée l'app). Sans dépendance
// à Electron : les objets reçus n'ont que la forme utile, les tests passent des faux (tests/app-securite.test.ts).
// Ce qui vaut déjà hors de l'app (moteur, studio, rendu) est en place ailleurs : CSP et garde réseau du rendu
// (src/rendu/bac-a-sable.ts), cadre des scènes libres et jeton de l'API (src/libre/protocole-cadre.ts,
// src/serveur/api.ts). Ici, ce que seule l'app peut faire :
// - fenêtre sans Node (contextIsolation, sandbox, pas de nodeIntegration, pas de <webview>) ;
// - isolation des iframes sandbox dans leur propre processus : une scène qui boucle ne fige pas le studio ;
// - toute requête de la fenêtre hors du studio local refusée (session.webRequest), y compris la navigation d'un
//   cadre de scène libre, que la CSP ne sait pas empêcher dans un navigateur ;
// - aucune permission (caméra, micro, notifications…), aucune fenêtre ouverte par la page.
// Branchement (lot 0.3) : `avantPret(app)` avant `app.whenReady()`, puis `brancherSecurite(fenetre.webContents,
// session.defaultSession, origine, shell)` à la création de la fenêtre, avec `webPreferences: PREFERENCES_FENETRE`.

import { LIEN_REGLAGES_APP, lienReglagesApp, PANNEAUX_REGLAGES_APP, type PanneauReglagesApp } from "../src/libre";

export const PREFERENCES_FENETRE = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  experimentalFeatures: false,
  navigateOnDragDrop: false,
  safeDialogs: true,
} as const;

// Commutateurs de Chromium posés avant le démarrage : processus à part par site et pour chaque iframe sandbox.
export const COMMUTATEURS: [string, string?][] = [["site-per-process"], ["enable-features", "IsolateSandboxedIframes"]];

type App = { commandLine: { appendSwitch: (nom: string, valeur?: string) => void } };
export function avantPret(app: App) {
  for (const [nom, valeur] of COMMUTATEURS) app.commandLine.appendSwitch(nom, valeur);
}

// Origine du studio local servi par le moteur : http://127.0.0.1:<port> (ou localhost), rien d'autre.
export function origineStudio(adresse: string): string {
  const u = new URL(adresse);
  if (u.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(u.hostname) || !u.port) throw new Error(`adresse du studio non locale : ${adresse}`);
  return u.origin;
}

// Requête de la fenêtre (page du studio et cadres) : le studio, et les données en ligne. Tout le reste est refusé,
// d'où qu'il vienne (scène libre qui navigue, image distante, script injecté).
export function requeteAutorisee(url: string, origine: string): boolean {
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("devtools:")) return true;
  try {
    return new URL(url).origin === origine;
  } catch {
    return false;
  }
}

// Navigation : la page principale reste dans le studio ; un cadre ne charge que sa page à lui, une fois.
export function navigationAutorisee(url: string, origine: string, principal: boolean): boolean {
  if (!requeteAutorisee(url, origine) || url.startsWith("data:") || url.startsWith("blob:")) return false;
  const chemin = new URL(url).pathname;
  return principal ? !chemin.startsWith("/bac-a-sable/") : chemin === "/bac-a-sable/";
}

// Lien vers l'extérieur cliqué dans la page principale (aide, site du client) : ouvert dans le navigateur du
// système, jamais dans l'app ; un cadre de scène libre n'ouvre rien.
export function lienExterne(url: string, depuisPrincipal: boolean): string | null {
  if (!depuisPrincipal) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

type Evenement = { preventDefault: () => void };
type Cadre = { parent: unknown | null } | null | undefined;
type WebContents = {
  on: (nom: string, f: (...a: never[]) => void) => void;
  setWindowOpenHandler: (f: (d: { url: string; referrer?: { url: string } }) => { action: "deny" | "allow" }) => void;
};
type Session = {
  webRequest: { onBeforeRequest: (f: (d: { url: string }, rappel: (r: { cancel: boolean }) => void) => void) => void };
  setPermissionRequestHandler: (f: (wc: unknown, permission: string, rappel: (ok: boolean) => void) => void) => void;
  setPermissionCheckHandler: (f: () => boolean) => void;
};
type Shell = { openExternal: (url: string) => unknown };

export { LIEN_REGLAGES_APP };

export function brancherSecurite(wc: WebContents, session: Session, origine: string, shell: Shell, refus: (quoi: string) => void = () => undefined, ouvrirReglages: (panneau?: PanneauReglagesApp) => void = () => undefined) {
  session.webRequest.onBeforeRequest((d, rappel) => {
    const ok = requeteAutorisee(d.url, origine);
    if (!ok) refus(`requête refusée : ${d.url}`);
    rappel({ cancel: !ok });
  });
  session.setPermissionRequestHandler((_wc, permission, rappel) => { refus(`permission refusée : ${permission}`); rappel(false); });
  session.setPermissionCheckHandler(() => false);
  // Electron 28+ : will-frame-navigate couvre la page et ses cadres ; will-navigate la page principale.
  (wc.on as (n: string, f: (e: Evenement & { url: string; frame?: Cadre; isMainFrame?: boolean }) => void) => void)("will-frame-navigate", (e) => {
    const principal = e.isMainFrame ?? !e.frame?.parent;
    if (!navigationAutorisee(e.url, origine, principal)) { refus(`navigation refusée : ${e.url}`); e.preventDefault(); }
  });
  (wc.on as (n: string, f: (e: Evenement, url: string) => void) => void)("will-navigate", (e, url) => {
    if (!navigationAutorisee(url, origine, true)) { refus(`navigation refusée : ${url}`); e.preventDefault(); }
  });
  (wc.on as (n: string, f: (e: Evenement) => void) => void)("will-attach-webview", (e) => e.preventDefault());
  wc.setWindowOpenHandler((d) => {
    const principal = !d.referrer?.url || new URL(d.referrer.url).pathname !== "/bac-a-sable/";
    if (principal && d.url === LIEN_REGLAGES_APP) { ouvrirReglages(); return { action: "deny" }; }
    const panneau = principal ? PANNEAUX_REGLAGES_APP.find((p) => d.url === lienReglagesApp(p)) : undefined;
    if (panneau) { ouvrirReglages(panneau); return { action: "deny" }; }
    const lien = lienExterne(d.url, principal);
    if (lien) shell.openExternal(lien);
    return { action: "deny" };
  });
}
