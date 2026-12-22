// Service worker du studio web (lot W3) : sert /api et /media dans le navigateur, sur OPFS (src/stockage/api-web.ts),
// avec les mêmes adresses que le studio local. Le reste (pages, scripts, bruitages) part au serveur de fichiers.
// Chaque écriture prévient les pages ouvertes, qui sauvegardent le projet en R2 (ui/src/web.ts).
import { creerApiWeb } from "../../src/stockage/api-web";
import { stockageOpfs } from "../../src/stockage/opfs";

declare const self: ServiceWorkerGlobalScope;

const api = creerApiWeb(stockageOpfs(), {
  // Police de repli d'un projet sans site (lot W7), servie avec le studio.
  police: () => fetch("/polices/figtree-variable.woff2").then((r) => { if (!r.ok) throw new Error("police du studio introuvable"); return r.blob(); }),
  apresEcriture: (projet) => {
    self.clients.matchAll({ type: "window" }).then((cs) => { for (const c of cs) c.postMessage({ type: "modifie", projet }); });
  },
});

self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !/^\/(api|media)\//.test(url.pathname + (url.pathname.endsWith("/") ? "" : "/"))) return;
  e.respondWith(api(e.request).then((r) => r ?? fetch(e.request)));
});
