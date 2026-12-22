// Preload de la page cachée d'enregistrement de l'écran (lot 0.6) : deux appels, rien d'autre (liste fermée).
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("msEcran", {
  demarre: () => ipcRenderer.send("ecran:demarre"),
  termine: (octets: Uint8Array | { erreur: string }) => ipcRenderer.send("ecran:termine", octets),
});
