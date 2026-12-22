// Enregistrement de l'écran sous Windows (lot 0.6) : la partie qui touche Electron et le système, branchée sur
// l'orchestration pure (ecran.ts). Non exécutable sur le Mac d'Alexis (garde de plateforme dans main.ts) : à vérifier sur
// un vrai Windows, voir docs/sessions/lot-0-6-piper.md.
// - Image : fenêtre cachée de l'app (page app/pages/ecran.html) qui appelle getDisplayMedia ; le processus principal
//   répond à la demande en donnant l'écran principal (desktopCapturer), sans fenêtre de choix, puis la page enregistre
//   en WebM (MediaRecorder) et renvoie les octets par une liste fermée d'appels (preload-ecran.ts).
// - Clics : uiohook-napi (module natif, Windows seulement) dans ce processus ; ses coordonnées sont des pixels
//   physiques, ramenées en points par screen.screenToDipPoint pour coller au format de l'outil du Mac.
import { BrowserWindow, desktopCapturer, ipcMain, screen, session } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import type { DepsEcran, Souris } from "./ecran";

type EvenementSouris = { x: number; y: number; button?: number };
type Hook = { on(e: string, f: (ev: EvenementSouris) => void): void; off(e: string, f: (ev: EvenementSouris) => void): void; start(): void; stop(): void };

function sourisUiohook(): Souris {
  let actif: { hook: Hook; deplacement: (e: EvenementSouris) => void; clic: (e: EvenementSouris) => void } | null = null;
  return {
    demarrer(surDeplacement, surClic) {
      // Chargé à la demande : le module natif n'existe que dans l'app Windows (le Mac a son outil Swift).
      const { uIOhook } = require("uiohook-napi") as { uIOhook: Hook };
      const enPoints = (e: EvenementSouris) => screen.screenToDipPoint({ x: e.x, y: e.y });
      const deplacement = (e: EvenementSouris) => { const p = enPoints(e); surDeplacement(p.x, p.y); };
      // Boutons de uiohook : 1 gauche, 2 droit, 3 milieu ; comme l'outil du Mac, gauche et droit seulement.
      const clic = (e: EvenementSouris) => { if (e.button === 1 || e.button === 2) { const p = enPoints(e); surClic(p.x, p.y); } };
      uIOhook.on("mousemove", deplacement);
      uIOhook.on("mousedown", clic);
      uIOhook.start();
      actif = { hook: uIOhook, deplacement, clic };
    },
    arreter() {
      if (!actif) return;
      const { hook, deplacement, clic } = actif;
      hook.off("mousemove", deplacement);
      hook.off("mousedown", clic);
      hook.stop();
      actif = null;
    },
  };
}

export function depsEcranElectron(o: { pages: string; preload: string; noter: (m: string) => void }): DepsEcran {
  return {
    maintenant: () => performance.now() / 1000,
    ecranEnPoints: () => { const b = screen.getPrimaryDisplay().bounds; return { largeur: b.width, hauteur: b.height }; },
    ecrire: (chemin, contenu) => writeFileSync(chemin, contenu),
    noter: o.noter,
    souris: sourisUiohook(),
    filmer: (secondes, auDemarrage) => new Promise<Uint8Array>((resolve, reject) => {
      const s = session.fromPartition(`ecran-${Date.now()}`);
      const base = pathToFileURL(o.pages).href + "/";
      s.webRequest.onBeforeRequest((d, rappel) => {
        const ok = d.url.startsWith(base) || d.url.startsWith("blob:") || d.url.startsWith("devtools:");
        if (!ok) o.noter(`écran : requête refusée ${d.url.slice(0, 200)}`);
        rappel({ cancel: !ok });
      });
      s.setPermissionRequestHandler((_w, _p, rappel) => rappel(false));
      s.setPermissionCheckHandler(() => false);
      // getDisplayMedia : l'écran principal, sans fenêtre de choix.
      s.setDisplayMediaRequestHandler((_req, rappel) => {
        desktopCapturer.getSources({ types: ["screen"] }).then((sources) => {
          const principal = String(screen.getPrimaryDisplay().id);
          const source = sources.find((x) => x.display_id === principal) ?? sources[0];
          if (!source) { rappel({}); return; }
          rappel({ video: source });
        }).catch(() => rappel({}));
      });
      const w = new BrowserWindow({ show: false, width: 400, height: 300, title: "MotionStudio : écran",
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, session: s, preload: o.preload, backgroundThrottling: false } });
      w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      w.webContents.on("will-navigate", (e) => e.preventDefault());
      let fini = false;
      const delai = setTimeout(() => fin(new Error("l'enregistrement de l'écran n'a pas répondu à temps")), (secondes + 60) * 1000);
      const ecouteDemarre = (e: Electron.IpcMainEvent) => { if (e.sender === w.webContents) auDemarrage(); };
      const ecouteTermine = (e: Electron.IpcMainEvent, octets: Uint8Array | { erreur: string }) => {
        if (e.sender !== w.webContents) return;
        if (octets && "erreur" in octets) fin(new Error(octets.erreur)); else fin(null, octets as Uint8Array);
      };
      function fin(erreur: Error | null, octets?: Uint8Array) {
        if (fini) return;
        fini = true;
        clearTimeout(delai);
        ipcMain.removeListener("ecran:demarre", ecouteDemarre);
        ipcMain.removeListener("ecran:termine", ecouteTermine);
        if (!w.isDestroyed()) w.destroy();
        if (erreur) reject(erreur); else resolve(new Uint8Array(octets!));
      }
      ipcMain.on("ecran:demarre", ecouteDemarre);
      ipcMain.on("ecran:termine", ecouteTermine);
      w.loadURL(`${pathToFileURL(join(o.pages, "ecran.html")).href}?secondes=${secondes}`).catch((e) => fin(e as Error));
    }),
  };
}
