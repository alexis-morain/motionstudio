// Studio web (lot W3) : le studio de ui/src servi en fichiers statiques. Ses adresses /api et /media sont servies dans
// le navigateur par le service worker (sw.ts) sur OPFS ; le rendu se fait dans la page. Avant le studio : service
// worker en place, projets revenus de la sauvegarde R2 si elle est réglée.
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import { tx } from "../src/i18n";

(globalThis as { MS_WEB?: boolean }).MS_WEB = true;
const racine = createRoot(document.getElementById("racine")!);

function message(texte: string) {
  racine.render(<main style={{ padding: 32, fontFamily: "system-ui" }}><p>{texte}</p></main>);
}

async function demarrer() {
  if (!("serviceWorker" in navigator) || !navigator.storage?.getDirectory) {
    message(tx().web.navigateur);
    return;
  }
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  // Premier lancement : le service worker prend la page (clients.claim) ; sinon, un rechargement suffit.
  if (!navigator.serviceWorker.controller) {
    await new Promise<void>((ok) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => ok(), { once: true });
      setTimeout(ok, 3000);
    });
    if (!navigator.serviceWorker.controller) { location.reload(); return; }
  }
  const web = await import("../src/web");
  web.installerGardeCle();
  await web.restaurerAuLancement();
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.type === "modifie") web.programmerSauvegarde(String(e.data.projet)); });
  // Accès pour les essais et le pilotage (Playwright) : réglage de la sauvegarde, état.
  (globalThis as { msWeb?: unknown }).msWeb = web;
  const { App } = await import("../src/App");
  racine.render(<App />);
}

demarrer().catch((e) => message(tx().web.echec(String((e as Error)?.message ?? e))));
