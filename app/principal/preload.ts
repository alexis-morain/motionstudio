// Preload des pages de l'app (premier lancement, réglages), jamais du studio : la fenêtre du studio n'a aucun pont
// vers le processus principal (les scènes libres y tournent, dans leurs cadres). Fenêtre en bac à sable : seuls
// contextBridge et ipcRenderer sont exposés, par une liste fermée d'appels.
import { contextBridge, ipcRenderer } from "electron";

type Progres = { quoi: string; part: number };

contextBridge.exposeInMainWorld("msApp", {
  lire: () => ipcRenderer.invoke("reglages:lire"),
  enregistrer: (r: unknown) => ipcRenderer.invoke("reglages:enregistrer", r),
  poserCle: (id: string, cle: string | null) => ipcRenderer.invoke("reglages:cle", id, cle),
  tester: (c: unknown) => ipcRenderer.invoke("reglages:tester", c),
  poserCleElevenLabs: (cle: string | null) => ipcRenderer.invoke("reglages:elevenlabs", cle),
  testerElevenLabs: () => ipcRenderer.invoke("reglages:elevenlabs-tester"),
  choisirDossierFilms: () => ipcRenderer.invoke("reglages:films-choisir"),
  dossierFilmsParDefaut: () => ipcRenderer.invoke("reglages:films-defaut"),
  ouvrirDossierFilms: () => ipcRenderer.invoke("reglages:films-ouvrir"),
  connecterChatgpt: (nouveau?: boolean) => ipcRenderer.invoke("chatgpt:connecter", nouveau === true),
  accueilChatgptVu: () => ipcRenderer.invoke("chatgpt:accueil-vu"),
  deconnecterChatgpt: () => ipcRenderer.invoke("chatgpt:deconnecter"),
  modelesChatgpt: () => ipcRenderer.invoke("chatgpt:modeles"),
  etatClaudeCode: () => ipcRenderer.invoke("claude:etat"),
  installerClaudeCode: () => ipcRenderer.invoke("claude:installer"),
  connecterClaudeCode: (methode: "abonnement" | "console") => ipcRenderer.invoke("claude:connecter", methode),
  annulerClaudeCode: () => ipcRenderer.invoke("claude:annuler"),
  connexion: (email: string) => ipcRenderer.invoke("reglages:connexion", email),
  verifier: (code: string) => ipcRenderer.invoke("reglages:verifier", code),
  deconnexion: () => ipcRenderer.invoke("reglages:deconnexion"),
  installerWhisper: () => ipcRenderer.invoke("reglages:whisper"),
  journaux: () => ipcRenderer.invoke("reglages:journaux"),
  reessayer: () => ipcRenderer.invoke("premier:reessayer"),
  continuer: () => ipcRenderer.invoke("premier:continuer"),
  surProgres: (f: (p: Progres) => void) => { ipcRenderer.on("progres", (_e, p: Progres) => f(p)); },
  surPanneau: (f: (panneau: string) => void) => { ipcRenderer.on("panneau", (_e, p: string) => f(p)); },
  surRelance: (f: (enAttente: boolean) => void) => { ipcRenderer.on("relance", (_e, a: boolean) => f(a)); },
  surInstallation: (f: (etat: "ok" | "echec") => void) => { ipcRenderer.on("installation", (_e, etat: "ok" | "echec") => f(etat)); },
});
