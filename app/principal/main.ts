// Processus principal de l'app de bureau MotionStudio (lot 0.3).
// - Lance le moteur (runtime Bun embarqué + moteur regroupé) qui sert le studio et son API sur la boucle locale
//   (port choisi par le système, jeton tiré à chaque lancement), et ouvre la fenêtre du studio dessus, avec la
//   sécurité du lot 0.4 (app/securite.ts). Plus de navigateur externe ni de lanceur AppleScript.
// - Rend les films dans une fenêtre cachée de l'app (Chromium d'Electron) quand le moteur le demande (pont.ts) ;
//   le moteur serveur reste en secours (décision W-9).
// - Premier lancement : Chrome de Remotion (moteur serveur, contrôle de mise en page, étude) téléchargé avec sa
//   progression ; Claude Code installé et connecté si l'utilisateur le demande.
// - Réglages : mode Claude, clé API dans safeStorage, modèle whisper.
import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, session, shell, type IpcMainInvokeEvent } from "electron";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { avantPret, brancherSecurite, origineStudio, PREFERENCES_FENETRE } from "../securite";
import { claudeCodeApp } from "./claude-code";
import { envMoteur, lireLigneMoteur, type LancementMoteur } from "./moteur";
import { navigationRenduAutorisee, requeteChatgpt, requeteDuRendu, requeteEcran } from "./pont";
import { stockageApp, MESSAGE_CHATGPT_ILLISIBLE } from "./chatgpt-app";
import { accueilVu, connecter as connecterChatgpt, deconnecter as deconnecterChatgpt, jetonActuel as jetonChatgpt } from "../../src/claude/chatgpt-flux";
import { LIEN_USAGE, listerModeles as modelesChatgpt } from "../../src/claude/chatgpt-commun";
import { testerChatgpt } from "../../src/claude/chatgpt";
import { testerFournisseur } from "../../src/claude/fournisseur-commun";
import { CATALOGUE, fournisseurDe, variablesCle } from "../../src/claude/fournisseurs";
import { enregistrerEcranApp } from "./ecran";
import { creerRelance } from "./relance";
import { lirePreferences } from "../../src/preferences-commun";
import { dossierDesFilms, FICHIER_DOSSIER_FILMS } from "../../src/chemins-app";
import { langueDuSysteme } from "../../src/i18n/langue";
import type { PanneauReglagesApp } from "../../src/libre";
import { changerDossierFilms, etatFilms, lireCleElevenLabs, nombreDeFilms, testerElevenLabs } from "./reglages-voix";
import { texteApp } from "./textes";
import { envClaude, envService, lireReglages, lireSecretChiffre, MESSAGE_CLE_ILLISIBLE, messageConnexionRefusee, type Reglages } from "./reglages";
import { cheminDeConnexion, commandeCheminDeConnexion } from "./systeme";

const TELEMETRIE_REMOTION = "https://www.remotion.pro/api/track/register-usage-point";
// Dossier de l'app (app/ depuis le dépôt, app.asar une fois empaquetée) : pas __dirname, que bun build fige au chemin de construction.
const DOSSIER_APP = app.getAppPath();
const PAGES = join(DOSSIER_APP, "pages");
const PRELOAD = join(DOSSIER_APP, "dist", "preload.cjs");
const PRELOAD_ECRAN = join(DOSSIER_APP, "dist", "preload-ecran.cjs");

app.setName("MotionStudio");
avantPret(app);
// Tests (app/parcours) : un dossier de données à part, pour ne pas toucher aux films de l'utilisateur.
if (process.env.MS_DONNEES_APP) app.setPath("userData", process.env.MS_DONNEES_APP);
const DONNEES = app.getPath("userData");
const JOURNAUX = join(DONNEES, "journaux");
mkdirSync(JOURNAUX, { recursive: true });
const journal = (quoi: string) => appendFileSync(join(JOURNAUX, "app.log"), `${new Date().toISOString()} ${quoi}\n`);
// Deux instances sur les mêmes données se disputeraient les films : une seule par dossier de données (le verrou
// d'Electron suit userData, d'où sa place après MS_DONNEES_APP).
const seule = app.requestSingleInstanceLock();
if (!seule) { journal("une autre instance tourne déjà sur ces données : fermeture"); app.quit(); }

let fenetre: BrowserWindow | null = null;
let fenetreReglages: BrowserWindow | null = null;
let fenetrePremier: BrowserWindow | null = null;
let moteur: ChildProcess | null = null;
// Port du studio gardé d'un redémarrage du moteur à l'autre : la sécurité de la fenêtre est liée à son origine.
let portStudio = 0;
let travauxEnCours = 0;
let pont: { url: string; jeton: string } | null = null;
let chemin = process.env.PATH ?? "";

// ---------- réglages et secrets (safeStorage) ----------

const FICHIER_REGLAGES = join(DONNEES, "reglages.json");
// Secrets chiffrés : « cle » (Anthropic, fichier historique), « session » (service), « cle-<fournisseur> », une clé par fournisseur.
type NomSecret = "cle" | "session" | "elevenlabs" | `cle-${string}`;
const fichierSecret = (nom: NomSecret) => join(DONNEES, `${nom}.chiffre`);
const nomCleFournisseur = (id: string): NomSecret => (id === "anthropic" ? "cle" : `cle-${id}`);
// Claude Code, celui de la machine (PATH de l'utilisateur) ou celui que l'app a téléchargé : le mode par défaut en dépend.
const claudeCode = claudeCodeApp({
  env: () => ({ ...process.env, PATH: chemin, MS_TRAVAIL: lancement().travail }), racine: () => lancement().env.MS_RACINE,
  installer: () => executerMoteur(["installer", "claude"], relayerProgres),
  change: async () => { if (!enDemarrage) await relance.demander(); },
});
const lireReglagesApp = (): Reglages => lireReglages(existsSync(FICHIER_REGLAGES) ? JSON.parse(readFileSync(FICHIER_REGLAGES, "utf8")) : null, { claudeCode: claudeCode.present() });
function etatSecret(nom: NomSecret) {
  const f = fichierSecret(nom);
  const e = lireSecretChiffre(existsSync(f) ? readFileSync(f) : null, (b) => safeStorage.decryptString(b), safeStorage.isEncryptionAvailable());
  if (e.illisible) journal(`secret « ${nom} » illisible (app reconstruite ou Trousseau refusé) : à ressaisir`);
  return e;
}
const lireSecret = (nom: NomSecret) => etatSecret(nom).valeur;
function ecrireSecret(nom: NomSecret, valeur: string | null) {
  if (valeur === null) { rmSync(fichierSecret(nom), { force: true }); return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error("chiffrement du système indisponible : la clé ne peut pas être gardée");
  writeFileSync(fichierSecret(nom), safeStorage.encryptString(valeur), { mode: 0o600 });
}

// Abonnement ChatGPT : un enregistrement chiffré (comptes, hôte), jetons tenus par ce processus seul.
const FICHIER_CHATGPT = join(DONNEES, "chatgpt.chiffre");
const stockageChatgpt = stockageApp({
  lire: () => (existsSync(FICHIER_CHATGPT) ? readFileSync(FICHIER_CHATGPT) : null),
  ecrire: (b) => { if (b === null) rmSync(FICHIER_CHATGPT, { force: true }); else writeFileSync(FICHIER_CHATGPT, b, { mode: 0o600 }); },
  chiffrer: (t) => safeStorage.encryptString(t), dechiffrer: (b) => safeStorage.decryptString(b), disponible: () => safeStorage.isEncryptionAvailable(),
});
const chatgptConnecteApp = async () => !!(await stockageChatgpt.actif())?.jetons;
// Clés des fournisseurs et connexion ChatGPT, tels que le moteur les reçoit (seul le fournisseur choisi les reçoit, envClaude).
async function secretsClaude() {
  const cles: Record<string, string> = {};
  for (const f of CATALOGUE) { const v = lireSecret(nomCleFournisseur(f.id)); if (v) cles[f.id] = v; }
  return { cle: lireSecret("cle"), cles, session: lireSecret("session"), chatgptConnecte: await chatgptConnecteApp() };
}

// Langue des fenêtres natives et des menus : celle choisie dans le studio (preferences.json), sinon celle du système.
function langueApp(): "fr" | "en" {
  try {
    const choisie = lirePreferences(JSON.parse(readFileSync(join(DONNEES, "preferences.json"), "utf8"))).langue;
    if (choisie) return choisie;
  } catch { /* pas encore de préférences */ }
  return langueDuSysteme(app.getPreferredSystemLanguages());
}
const T = (texte: string) => texteApp(texte, langueApp());
const dossierFilmsChoisi = () => { const f = join(DONNEES, FICHIER_DOSSIER_FILMS); return existsSync(f) ? readFileSync(f, "utf8").trim() : null; };

// Même port d'un lancement à l'autre : ce que le studio garde dans la fenêtre (langue, tuto déjà vu) est lié à son adresse.
const FICHIER_PORT = join(DONNEES, "port.txt");
async function portHabituel(): Promise<number> {
  const p = existsSync(FICHIER_PORT) ? Number(readFileSync(FICHIER_PORT, "utf8")) : 0;
  if (!Number.isInteger(p) || p < 1024 || p > 65535) return 0;
  return new Promise((r) => {
    const essai = createServer();
    essai.once("error", () => r(0)); // pris par un autre programme : le système en choisit un
    essai.listen(p, "127.0.0.1", () => essai.close(() => r(p)));
  });
}

// ---------- moteur ----------

function lancement(): LancementMoteur {
  return envMoteur({
    empaquetee: app.isPackaged, ressources: process.resourcesPath, depot: join(DOSSIER_APP, ".."), donnees: DONNEES,
    plateforme: process.platform, version: app.getVersion(), bun: process.env.MS_BUN ?? "bun", bureau: pont ?? undefined,
  });
}

// Moteur regroupé : sans auto-installation de paquets par Bun.
const argsRuntime = (l: LancementMoteur) => (l.script.endsWith(".js") ? ["--no-install", l.script] : [l.script]);

// Secrets du moteur lus d'avance (envProcessus est synchrone) : rafraîchis à chaque lancement du moteur.
let secretsMoteur: Awaited<ReturnType<typeof secretsClaude>> = { cles: {} };
function envProcessus(l: LancementMoteur): NodeJS.ProcessEnv {
  const chrome = existsSync(join(DONNEES, "chrome.txt")) ? readFileSync(join(DONNEES, "chrome.txt"), "utf8").trim() : "";
  return { ...process.env, PATH: chemin, ...l.env, ...envService(lireReglagesApp(), { session: lireSecret("session") }), ...envClaude(lireReglagesApp(), { ...secretsMoteur, session: lireSecret("session") }), ...(lireSecret("elevenlabs") ? { MS_CLE_ELEVENLABS: lireSecret("elevenlabs")! } : {}), ...(etatSecret("cle").illisible ? { MS_CLE_ILLISIBLE: "1" } : {}), ...(chrome && !process.env.MS_CHROME ? { MS_CHROME: chrome, MS_CHROME_AUTO: "1" } : {}) };
}

// Commande du moteur à part (installations) : lignes de progression relayées.
function executerMoteur(args: string[], surLigne: (l: string) => void, envEnPlus: Record<string, string> = {}): Promise<number> {
  const l = lancement();
  mkdirSync(l.travail, { recursive: true });
  const p = spawn(l.runtime, [...argsRuntime(l), ...args], { cwd: l.travail, env: { ...envProcessus(l), ...envEnPlus }, stdio: ["ignore", "pipe", "pipe"] });
  let reste = "";
  p.stdout!.on("data", (d: Buffer) => { reste += d.toString(); const lignes = reste.split("\n"); reste = lignes.pop()!; lignes.forEach(surLigne); });
  p.stderr!.on("data", (d: Buffer) => journal(`[${args[0]}] ${d.toString().trim()}`));
  return new Promise((r) => p.on("close", (code) => r(code ?? 1)));
}

// Progression d'une installation, vers les pages de l'app ouvertes (réglages, premier lancement).
function relayerProgres(ligne: string) {
  const { progres } = lireLigneMoteur(ligne.trim());
  if (progres) for (const w of [fenetreReglages, fenetrePremier]) if (w && !w.isDestroyed()) w.webContents.send("progres", progres);
}

async function demarrerMoteur(): Promise<string> {
  secretsMoteur = await secretsClaude();
  const l = lancement();
  mkdirSync(l.travail, { recursive: true });
  journal(`moteur : ${l.runtime} ${l.script} ui (travail ${l.travail})`);
  // Entrée standard en tube : le moteur s'arrête quand elle se ferme, donc avec l'app, même tuée (pas d'orphelin).
  const p = spawn(l.runtime, [...argsRuntime(l), "ui", "--port", String(portStudio), "--sans-navigateur"], { cwd: l.travail, env: envProcessus(l), stdio: ["pipe", "pipe", "pipe"] });
  moteur = p;
  return new Promise((resoudre, rejeter) => {
    let reste = "";
    p.stdout!.on("data", (d: Buffer) => {
      reste += d.toString();
      const lignes = reste.split("\n");
      reste = lignes.pop()!;
      for (const ligne of lignes) {
        journal(`[moteur] ${ligne}`);
        const lu = lireLigneMoteur(ligne.trim());
        if (lu.travaux !== undefined && moteur === p) { travauxEnCours = lu.travaux; relance.travaux(lu.travaux); }
        if (lu.studio) { portStudio = Number(new URL(lu.studio).port); writeFileSync(FICHIER_PORT, String(portStudio)); resoudre(lu.studio); }
      }
    });
    p.stderr!.on("data", (d: Buffer) => journal(`[moteur] ${d.toString().trim()}`));
    p.on("exit", (code) => { if (moteur === p) { moteur = null; travauxEnCours = 0; relance.travaux(0); } rejeter(new Error(`le moteur s'est arrêté (code ${code}) : voir ${join(JOURNAUX, "app.log")}`)); });
  });
}

function arreterMoteur(): Promise<void> {
  const p = moteur;
  moteur = null;
  if (!p || p.exitCode !== null) return Promise.resolve();
  return new Promise((r) => { p.once("exit", () => r()); p.kill(); });
}

// ---------- pont de rendu : fenêtres cachées de l'app ----------

async function ouvrirFenetreRendu(page: string, temoin?: string) {
  const origine = new URL(page).origin;
  const s = session.fromPartition(`rendu-${randomBytes(6).toString("hex")}`);
  // Témoin HttpOnly du serveur de rendu local (lot 1.3) : la page ne peut pas le lire ; sans lui, le serveur refuse tout.
  if (temoin) await s.cookies.set({ url: origine, name: "ms_rendu", value: temoin, httpOnly: true, sameSite: "strict" });
  s.webRequest.onBeforeRequest((d, rappel) => {
    const ok = d.url.startsWith("data:") || d.url.startsWith("blob:") || d.url === TELEMETRIE_REMOTION || (() => { try { return new URL(d.url).origin === origine; } catch { return false; } })();
    if (!ok) journal(`rendu : requête refusée ${d.url.slice(0, 200)}`);
    rappel({ cancel: !ok });
  });
  s.setPermissionRequestHandler((_wc, permission, rappel) => { journal(`rendu : permission refusée ${permission}`); rappel(false); });
  s.setPermissionCheckHandler(() => false);
  // Fenêtre cachée, sans ralentissement en arrière-plan : le rendu garde sa vitesse (Safari en arrière-plan : 60 à 544 s).
  const w = new BrowserWindow({ show: false, width: 1280, height: 720, title: "MotionStudio : rendu",
    webPreferences: { ...PREFERENCES_FENETRE, session: s, backgroundThrottling: false, paintWhenInitiallyHidden: true } });
  // Mêmes gardes que la fenêtre du studio : aucune fenêtre ouverte, aucune navigation hors de la page de rendu (page
  // principale et cadres des scènes libres), aucun <webview>.
  w.webContents.setWindowOpenHandler(({ url }) => { journal(`rendu : fenêtre refusée ${url.slice(0, 200)}`); return { action: "deny" }; });
  w.webContents.on("will-frame-navigate", (e) => {
    if (navigationRenduAutorisee(e.url, page, e.isMainFrame)) return;
    journal(`rendu : navigation refusée ${e.url.slice(0, 200)}`);
    e.preventDefault();
  });
  w.webContents.on("will-navigate", (e, url) => { if (url !== page) { journal(`rendu : navigation refusée ${url.slice(0, 200)}`); e.preventDefault(); } });
  w.webContents.on("will-attach-webview", (e) => e.preventDefault());
  w.webContents.on("page-title-updated", (_e, titre) => { if (/rendu fini/.test(titre)) setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 500); });
  // Filet : une page qui ne finit jamais est fermée au bout de 20 minutes (le moteur a son propre délai).
  setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 20 * 60_000);
  w.loadURL(page).catch((e) => journal(`rendu : ${e}`));
}

function demarrerPont(): Promise<{ url: string; jeton: string }> {
  const jeton = randomBytes(24).toString("base64url");
  const serveur = createServer(async (req, res) => {
    const morceaux: Buffer[] = [];
    for await (const m of req) morceaux.push(m as Buffer);
    const demande = () => new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers: req.headers as Record<string, string>,
      body: req.method === "POST" ? Buffer.concat(morceaux) : undefined });
    // Enregistrement de l'écran (lot 0.6) : Windows seulement (le Mac a screencapture et son outil de clics). La réponse
    // arrive à la fin de l'enregistrement : le moteur attend, puis convertit la vidéo et lit le journal des clics.
    if (req.url === "/ecran") {
      if (process.platform !== "win32") { res.writeHead(501).end(); return; }
      const e = await requeteEcran(demande(), jeton, dossierDesFilms({}, DONNEES));
      if ("erreur" in e) { res.writeHead(e.erreur).end(); return; }
      try {
        journal(`enregistrement de l'écran : ${e.secondes} s`);
        const { depsEcranElectron } = await import("./ecran-electron");
        const r = await enregistrerEcranApp(depsEcranElectron({ pages: PAGES, preload: PRELOAD_ECRAN, noter: journal }), e);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ video: r.video, clics: r.clics }));
      } catch (err) {
        journal(`enregistrement de l'écran impossible : ${(err as Error)?.message ?? err}`);
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ erreur: String((err as Error)?.message ?? err).slice(0, 300) }));
      }
      return;
    }
    // Jeton d'accès ChatGPT pour le moteur : à jour (renouvelé ici), jamais le refresh token.
    if (req.url?.startsWith("/chatgpt/jeton")) {
      const c = requeteChatgpt(demande(), jeton);
      if ("erreur" in c) { res.writeHead(c.erreur).end(); return; }
      try {
        const access = await jetonChatgpt(stockageChatgpt, { rejete: c.rejete });
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ access_token: access }));
      } catch (err) {
        journal(`jeton ChatGPT : ${(err as { code?: string })?.code ?? "erreur"}`);
        res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ erreur: String((err as Error)?.message ?? err).slice(0, 300) }));
      }
      return;
    }
    const r = await requeteDuRendu(demande(), jeton);
    if ("erreur" in r) { res.writeHead(r.erreur).end(); return; }
    journal(`rendu dans une fenêtre de l'app : ${r.page}`);
    await ouvrirFenetreRendu(r.page, r.temoin);
    res.writeHead(202).end();
  });
  return new Promise((r) => serveur.listen(0, "127.0.0.1", () => {
    const a = serveur.address();
    r({ url: `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`, jeton });
  }));
}

// ---------- fenêtres ----------

// Session des pages de l'app : à part de celle du studio (dont le filtre ne laisse passer que le serveur local), et
// limitée aux fichiers de app/pages ; aucune permission.
let sessionPages: Electron.Session | null = null;
function sessionDesPages() {
  if (sessionPages) return sessionPages;
  const s = session.fromPartition("pages-app");
  const base = pathToFileURL(PAGES).href + "/";
  s.webRequest.onBeforeRequest((d, rappel) => {
    const ok = d.url.startsWith(base) || d.url.startsWith("devtools:");
    if (!ok) journal(`pages : requête refusée ${d.url.slice(0, 200)}`);
    rappel({ cancel: !ok });
  });
  s.setPermissionRequestHandler((_wc, _p, rappel) => rappel(false));
  s.setPermissionCheckHandler(() => false);
  sessionPages = s;
  return s;
}

function fenetreDePage(page: string, o: { largeur: number; hauteur: number; titre: string; ancre?: string }) {
  const w = new BrowserWindow({ width: o.largeur, height: o.hauteur, title: o.titre, show: false, backgroundColor: "#ffffff", resizable: true,
    webPreferences: { ...PREFERENCES_FENETRE, preload: PRELOAD, session: sessionDesPages() } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.once("ready-to-show", () => w.show());
  w.loadFile(join(PAGES, page), { query: { langue: langueApp() }, ...(o.ancre ? { hash: o.ancre } : {}) });
  return w;
}

// Seules les pages de l'app (fichiers de app/pages) parlent au processus principal ; jamais le studio.
const depuisPageApp = (e: IpcMainInvokeEvent) => (e.senderFrame?.url ?? "").startsWith("file://") && e.senderFrame!.url.includes("/pages/");

async function ouvrirStudio() {
  const adresse = await demarrerMoteur();
  const origine = origineStudio(adresse);
  if (!fenetre || fenetre.isDestroyed()) {
    fenetre = new BrowserWindow({ width: 1440, height: 900, minWidth: 1024, minHeight: 680, title: "MotionStudio", show: false, backgroundColor: "#ffffff",
      webPreferences: { ...PREFERENCES_FENETRE } });
    brancherSecurite(fenetre.webContents, session.defaultSession, origine, shell, (quoi) => journal(`sécurité : ${quoi}`), ouvrirReglages);
    fenetre.once("ready-to-show", () => fenetre?.show());
    fenetre.on("closed", () => { fenetre = null; });
  }
  // Moteur relancé à la même adresse : recharger la page garde le film ouvert (loadURL ramènerait à l'accueil).
  const contenu = fenetre.webContents;
  if (contenu.getURL().startsWith(`${origine}/`)) {
    await new Promise<void>((r) => { contenu.once("did-stop-loading", () => r()); contenu.reload(); });
    return;
  }
  await fenetre.loadURL(adresse);
}

// Un réglage ne coupe jamais un travail en cours : la relance attend sa fin, la page des réglages le dit.
const relance = creerRelance({
  relancer: async () => { await arreterMoteur(); await ouvrirStudio(); },
  surAttente: (enAttente) => {
    journal(enAttente ? "réglage enregistré, relance du moteur à la fin du travail en cours" : "moteur relancé après le travail en cours");
    if (fenetreReglages && !fenetreReglages.isDestroyed()) fenetreReglages.webContents.send("relance", enAttente);
  },
  surErreur: (e) => journal(`relance du moteur impossible : ${(e as Error)?.message ?? e}`),
});

async function premierLancement(): Promise<void> {
  if (existsSync(join(DONNEES, "chrome.txt"))) return;
  const w = fenetreDePage("premier-lancement.html", { largeur: 620, hauteur: 640, titre: "MotionStudio" });
  fenetrePremier = w;
  await new Promise<void>((fini) => {
    const installer = async () => {
      // Deux essais avant d'afficher l'échec : le serveur de Remotion coupe parfois la connexion (ECONNRESET, vu le 8/12).
      let code = 1;
      for (let essai = 1; essai <= 2 && code !== 0 && !w.isDestroyed(); essai++) {
        if (essai > 1) journal("premier lancement : nouvel essai du téléchargement de Chrome");
        code = await executerMoteur(["installer", "chrome"], (ligne) => {
          const lu = lireLigneMoteur(ligne.trim());
          relayerProgres(ligne);
          if (lu.chrome) writeFileSync(join(DONNEES, "chrome.txt"), lu.chrome);
        });
      }
      if (w.isDestroyed()) return fini();
      w.webContents.send("installation", code === 0 ? "ok" : "echec");
    };
    ipcMain.handle("premier:reessayer", (e) => { if (depuisPageApp(e)) installer(); });
    ipcMain.handle("premier:continuer", (e) => { if (depuisPageApp(e)) { w.destroy(); fini(); } });
    w.on("closed", () => fini());
    w.webContents.once("did-finish-load", installer);
  });
  ipcMain.removeHandler("premier:reessayer");
  ipcMain.removeHandler("premier:continuer");
  fenetrePremier = null;
}

function ouvrirReglages(panneau?: PanneauReglagesApp) {
  if (fenetreReglages && !fenetreReglages.isDestroyed()) { fenetreReglages.focus(); if (panneau) fenetreReglages.webContents.send("panneau", panneau); return; }
  fenetreReglages = fenetreDePage("reglages.html", { largeur: 720, hauteur: 760, titre: T("Réglages de MotionStudio"), ancre: panneau });
  fenetreReglages.on("closed", () => { fenetreReglages = null; });
}

function brancherReglages() {
  const garde = <A extends unknown[], R>(f: (...a: A) => R) => (e: IpcMainInvokeEvent, ...a: A) => {
    if (!depuisPageApp(e)) throw new Error("refusé : seules les pages de l'app lisent les réglages");
    return f(...a);
  };
  ipcMain.handle("reglages:lire", garde(async () => {
    const l = lancement();
    const compte = await stockageChatgpt.actif();
    return {
      // Le catalogue des fournisseurs (sans clé, sans rien de secret) : la page n'importe aucun module du moteur.
      catalogue: CATALOGUE.map((f) => ({ id: f.id, nom: f.nom, local: f.local, adresseLibre: f.local || !f.urlBase, adresseObligatoire: !f.urlBase, adresse: f.urlBase ?? "", standard: f.modeles.standard ?? "", fort: f.modeles.fort ?? "", variables: variablesCle(f) })),
      cles: Object.fromEntries(CATALOGUE.filter((f) => !f.local).map((f) => [f.id, !!lireSecret(nomCleFournisseur(f.id))])),
      chatgpt: { connecte: !!compte?.jetons, email: compte?.email ?? "", accueil: !!compte?.jetons && !compte.accueil_vu, illisible: stockageChatgpt.illisible() ? MESSAGE_CHATGPT_ILLISIBLE : null, lien: LIEN_USAGE },
      reglages: lireReglagesApp(), cle: !!lireSecret("cle"), session: !!lireSecret("session"), chiffrement: safeStorage.isEncryptionAvailable(),
      cleIllisible: etatSecret("cle").illisible ? MESSAGE_CLE_ILLISIBLE : null, sessionIllisible: !!etatSecret("session").illisible,
      mcp: `claude mcp add --scope user motionstudio -- "${l.runtime}" ${l.env.MS_MCP.endsWith(".js") ? "--no-install " : ""}"${l.env.MS_MCP}"`,
      elevenlabs: { cle: !!lireSecret("elevenlabs"), illisible: !!etatSecret("elevenlabs").illisible },
      films: etatFilms(DONNEES, dossierFilmsChoisi()),
      claudeCode: await claudeCode.etat(), relanceEnAttente: relance.enAttente(),
      whisper: existsSync(join(l.env.MS_MODELES, "ggml-small.bin")), version: app.getVersion(),
    };
  }));
  ipcMain.handle("reglages:enregistrer", garde(async (r: unknown) => {
    writeFileSync(FICHIER_REGLAGES, JSON.stringify(lireReglages(r, { claudeCode: claudeCode.present() }), null, 2));
    await relance.demander();
    return lireReglagesApp();
  }));
  // Une clé par fournisseur du catalogue (hors local), chiffrée à part ; Anthropic garde son fichier d'avant.
  ipcMain.handle("reglages:cle", garde(async (id: unknown, cle: unknown) => {
    const f = fournisseurDe(String(id));
    if (!f || f.local) throw new Error("fournisseur inconnu, ou local (sans clé)");
    const v = cle === null ? null : String(cle).trim();
    if (v !== null && (v.length < 8 || v.length > 400 || /\s/.test(v))) throw new Error("clé invalide : une seule ligne, sans espace");
    if (v !== null && f.id === "anthropic" && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(v)) throw new Error("clé Anthropic attendue (sk-ant-…)");
    ecrireSecret(nomCleFournisseur(f.id), v);
    await relance.demander();
    return !!lireSecret(nomCleFournisseur(f.id));
  }));
  // Voix ElevenLabs : la clé du compte de l'utilisateur, chiffrée, passée au seul moteur local.
  ipcMain.handle("reglages:elevenlabs", garde(async (cle: unknown) => {
    ecrireSecret("elevenlabs", lireCleElevenLabs(cle));
    await relance.demander();
    return !!lireSecret("elevenlabs");
  }));
  ipcMain.handle("reglages:elevenlabs-tester", garde(() => testerElevenLabs(lireSecret("elevenlabs"))));
  // Dossier des films : choisi dans la boîte du système, donc jamais un chemin envoyé par une page.
  const changerFilms = async (nouveau: string | null) => {
    if (travauxEnCours > 0) throw new Error("un travail est en cours : change de dossier quand il est fini");
    const n = nombreDeFilms(dossierDesFilms({}, DONNEES));
    let copier = false;
    if (n > 0 && nouveau !== dossierFilmsChoisi()) {
      const o = { type: "question" as const, message: T("Copier aussi tes films dans ce dossier ?"), detail: T("Les originaux restent où ils sont. Sans copie, tes films actuels n'apparaissent plus dans le studio tant que tu n'es pas revenu à l'ancien dossier."),
        buttons: [T("Copier mes films"), T("Changer sans copier"), T("Annuler")], defaultId: 0, cancelId: 2 };
      const { response } = fenetreReglages ? await dialog.showMessageBox(fenetreReglages, o) : await dialog.showMessageBox(o);
      if (response === 2) return false;
      copier = response === 0;
    }
    await changerDossierFilms(DONNEES, nouveau, copier);
    await relance.demander();
    return true;
  };
  ipcMain.handle("reglages:films-choisir", garde(async () => {
    const o = { properties: ["openDirectory" as const, "createDirectory" as const], defaultPath: dossierDesFilms({}, DONNEES) };
    const r = fenetreReglages ? await dialog.showOpenDialog(fenetreReglages, o) : await dialog.showOpenDialog(o);
    return r.canceled || !r.filePaths[0] ? false : changerFilms(r.filePaths[0]);
  }));
  ipcMain.handle("reglages:films-defaut", garde(() => changerFilms(null)));
  ipcMain.handle("reglages:films-ouvrir", garde(() => { const d = dossierDesFilms({}, DONNEES); mkdirSync(d, { recursive: true }); return shell.openPath(d); }));
  // « Tester la connexion » : un appel minuscule du processus principal, avec la clé enregistrée (la page ne la voit pas).
  ipcMain.handle("reglages:tester", garde(async (c: unknown) => {
    const o = (c ?? {}) as { mode?: string; id?: string; url?: string; standard?: string; fort?: string };
    if (o.mode === "chatgpt") {
      const r = await testerChatgpt({ standard: o.standard || undefined, fort: o.fort || undefined }, (rejete) => jetonChatgpt(stockageChatgpt, { rejete }));
      return { fournisseur: r.fournisseur, modele: r.modele, reponse: r.texte.trim().slice(0, 80), cout: 0, connu: true, abonnement: true };
    }
    const f = fournisseurDe(String(o.id));
    if (!f) throw new Error("fournisseur inconnu");
    const reglage = lireReglages({ mode: "cle", fournisseur: { id: f.id, url: o.url, standard: o.standard, fort: o.fort } }).fournisseur!;
    const r = await testerFournisseur({ id: f.id, url: reglage.url, standard: reglage.standard, fort: reglage.fort }, { cle: f.local ? null : lireSecret(nomCleFournisseur(f.id)) ?? null });
    return { fournisseur: r.fournisseur, modele: r.modele, reponse: r.texte.trim().slice(0, 80), cout: r.cout, connu: r.connu };
  }));
  // Abonnement ChatGPT : navigateur du système (jamais une fenêtre de l'app), jetons chiffrés ici.
  ipcMain.handle("chatgpt:connecter", garde(async (nouveau: unknown) => {
    const r = await connecterChatgpt({ stockage: stockageChatgpt, nouveau: nouveau === true, ouvrir: (url) => shell.openExternal(url) });
    await relance.demander();
    return { email: r.compte.email ?? "", premiere: r.premiere, lien: LIEN_USAGE };
  }));
  ipcMain.handle("chatgpt:accueil-vu", garde(async () => { await accueilVu(stockageChatgpt); return true; }));
  ipcMain.handle("chatgpt:deconnecter", garde(async () => {
    const r = await deconnecterChatgpt({ stockage: stockageChatgpt });
    await relance.demander();
    return r;
  }));
  ipcMain.handle("chatgpt:modeles", garde(async () => modelesChatgpt(await jetonChatgpt(stockageChatgpt))));
  // Claude Code : installé sur un clic, connecté par sa propre commande ; l'app ne reçoit que son état.
  ipcMain.handle("claude:etat", garde(() => claudeCode.etat()));
  ipcMain.handle("claude:installer", garde(() => claudeCode.installer()));
  ipcMain.handle("claude:connecter", garde((methode: unknown) => claudeCode.connecter(methode)));
  ipcMain.handle("claude:annuler", garde(() => claudeCode.annuler()));
  // Service facultatif (celui qu'on héberge soi-même) : lien de connexion par mail, puis code du lien collé ici.
  ipcMain.handle("reglages:connexion", garde(async (email: unknown) => {
    const { service } = lireReglagesApp();
    if (!service) throw new Error("aucune adresse de service réglée");
    const r = await fetch(`${service}/v1/connexion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: String(email) }) });
    if (!r.ok) throw new Error(messageConnexionRefusee(r.status, await r.json().catch(() => null))); // le texte du service, pas le seul code HTTP
    return true;
  }));
  ipcMain.handle("reglages:verifier", garde(async (code: unknown) => {
    const { service } = lireReglagesApp();
    if (!service) throw new Error("aucune adresse de service réglée");
    const r = await fetch(`${service}/v1/connexion/verifier`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jeton: String(code).trim() }) });
    if (!r.ok) throw new Error(`lien expiré ou déjà utilisé (${r.status})`);
    const { session: s, email } = await r.json() as { session: string; email: string };
    ecrireSecret("session", s);
    await relance.demander();
    return { email };
  }));
  ipcMain.handle("reglages:deconnexion", garde(async () => { ecrireSecret("session", null); await relance.demander(); return true; }));
  ipcMain.handle("reglages:whisper", garde(async () => {
    const code = await executerMoteur(["installer", "whisper"], relayerProgres);
    if (code !== 0) throw new Error("téléchargement du modèle impossible : voir le journal de l'app");
    return true;
  }));
  ipcMain.handle("reglages:journaux", garde(() => shell.openPath(JOURNAUX)));
}

function menu() {
  const mac = process.platform === "darwin";
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: "MotionStudio", submenu: [
      { role: "about" as const, label: T("À propos de MotionStudio") }, { type: "separator" as const },
      { id: "reglages", label: T("Réglages…"), accelerator: "Cmd+,", click: () => ouvrirReglages() }, { type: "separator" as const },
      { role: "hide" as const, label: T("Masquer MotionStudio") }, { role: "hideOthers" as const, label: T("Masquer les autres") }, { type: "separator" as const },
      { role: "quit" as const, label: T("Quitter MotionStudio") },
    ] }] : [{ label: T("Fichier"), submenu: [{ id: "reglages", label: T("Réglages…"), accelerator: "Ctrl+,", click: () => ouvrirReglages() }, { role: "quit" as const, label: T("Quitter") }] }]),
    { label: T("Édition"), submenu: [{ role: "undo" as const, label: langueApp() === "en" ? "Undo" : "Annuler" }, { role: "redo" as const, label: T("Rétablir") }, { type: "separator" as const },
      { role: "cut" as const, label: T("Couper") }, { role: "copy" as const, label: T("Copier") }, { role: "paste" as const, label: T("Coller") }, { role: "selectAll" as const, label: T("Tout sélectionner") }] },
    { label: T("Présentation"), submenu: [{ role: "reload" as const, label: T("Recharger") }, { role: "togglefullscreen" as const, label: T("Plein écran") },
      ...(!app.isPackaged || process.env.MS_OUTILS === "1" ? [{ role: "toggleDevTools" as const, label: T("Outils de développement") }] : [])] },
    { role: "windowMenu" as const, label: T("Fenêtre") },
  ]));
}

app.on("second-instance", () => { if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); } });
// Entre la fenêtre du premier lancement et celle du studio, aucune fenêtre n'est ouverte : l'app ne se ferme pas là.
let enDemarrage = true;
app.on("window-all-closed", () => { if (!enDemarrage) app.quit(); });
app.on("before-quit", () => { relance.abandonner(); claudeCode.annuler(); void arreterMoteur(); });
app.on("activate", () => { if (!fenetre && app.isReady()) ouvrirStudio().catch(erreurFatale); });

function erreurFatale(e: unknown) {
  journal(`erreur : ${(e as Error)?.stack ?? e}`);
  dialog.showErrorBox(T("MotionStudio ne démarre pas"), `${(e as Error)?.message ?? e}\n\n${T("Journal")} : ${join(JOURNAUX, "app.log")}`);
  app.quit();
}

app.whenReady().then(async () => {
  if (!seule) return;
  if (process.platform !== "win32") {
    const shellUtilisateur = process.env.SHELL || "/bin/zsh";
    const [cmd, ...args] = commandeCheminDeConnexion(shellUtilisateur);
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 5000 });
    chemin = cheminDeConnexion(r.stdout ?? "", process.env.PATH ?? "/usr/bin:/bin:/usr/sbin:/sbin");
  }
  portStudio = await portHabituel();
  menu();
  brancherReglages();
  pont = await demarrerPont();
  journal(`démarrage ${app.getVersion()} (${app.isPackaged ? "empaquetée" : "dépôt"}), données ${DONNEES}`);
  // Bibliothèque de scènes livrée avec l'app : copiée une fois dans les données, où l'utilisateur en ajoute.
  const bibliotheque = join(lancement().env.MS_RACINE, "bibliotheque");
  if (!existsSync(join(DONNEES, "bibliotheque")) && existsSync(bibliotheque)) cpSync(bibliotheque, join(DONNEES, "bibliotheque"), { recursive: true });
  await premierLancement();
  await ouvrirStudio();
  enDemarrage = false;
  // Parcours de test (app/parcours) : l'app installée n'a plus --inspect (fusibles), on ne peut pas cliquer son menu.
  if (process.env.MS_OUVRIR_REGLAGES === "1") ouvrirReglages();
}).catch(erreurFatale);
