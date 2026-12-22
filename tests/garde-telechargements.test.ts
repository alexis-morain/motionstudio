// Garde des téléchargements du serveur de rendu (lot garde-remotion, défaut trouvé le 8/12 sous charge) : Remotion
// retire notre garde (`onDownload`) à la fin d'un rendu ; une requête de média tardive (`/proxy?src=…` envoyée par
// Chrome juste avant) était alors téléchargée sans contrôle : la cible a reçu `GET /proxy.mp4`. Correctif de Remotion
// (patches/) : sans garde posée, tout téléchargement non `data:` est refusé (échec fermé), la garde n'est retirée
// qu'une fois finis les téléchargements en cours, et une redirection n'est jamais suivie (la garde ne juge que l'URL
// de départ). Fonctions réelles de Remotion : serveur de médias (`serveStatic`),
// pose et retrait de la garde (`makeOrReuseServer`, le chemin des rendus qui réutilisent un serveur).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RenderInternals } from "@remotion/renderer";
import { gardeMedias } from "../src/rendu/bac-a-sable";

type Serveur = Awaited<ReturnType<typeof RenderInternals.serveStatic>>;
let serveur: Serveur;
let downloadMap: ReturnType<typeof RenderInternals.makeDownloadMap>;
let cible: ReturnType<typeof Bun.serve>;
const recues: string[] = [];
// Le serveur de Remotion lève parfois hors de toute promesse quand un téléchargement est refusé : noté, pas fatal.
const noter = () => {};

beforeAll(async () => {
  process.on("uncaughtException", noter);
  cible = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: async (r) => {
    const u = new URL(r.url);
    recues.push(`${r.method} ${u.pathname}`);
    // Source lente : un téléchargement « en vol » pendant que le rendu se termine.
    if (u.pathname === "/lente.mp4") await Bun.sleep(1500);
    return new Response("pas une vidéo");
  } });
  const dossier = mkdtempSync(join(tmpdir(), "ms-garde-"));
  writeFileSync(join(dossier, "index.html"), "<p>bundle</p>");
  downloadMap = RenderInternals.makeDownloadMap(48000);
  serveur = await RenderInternals.serveStatic(dossier, {
    port: null, downloadMap, remotionRoot: dossier, offthreadVideoThreads: 1,
    logLevel: "error", indent: false, offthreadVideoCacheSizeInBytes: null, binariesDirectory: null, forceIPv4: false,
  });
});
afterAll(async () => {
  await serveur?.close();
  cible?.stop(true);
  process.off("uncaughtException", noter);
});

const media = (chemin: string) => fetch(`http://127.0.0.1:${serveur.port}/proxy?src=${encodeURIComponent(`http://127.0.0.1:${cible.port}${chemin}`)}&time=0&transparent=false&toneMapped=false`)
  .then((r) => r.status, () => 0);
// Garde posée comme par un rendu qui réutilise le serveur ; rend la fonction de retrait de Remotion.
const poserGarde = async (ports: number[], erreurs = new Set<string>()) => {
  const r = await RenderInternals.makeOrReuseServer({ downloadMap, serveUrl: "", offthreadPort: serveur.port, closeServer: async () => {}, compositor: null, sourceMap: () => null } as never,
    {} as never, { onDownload: gardeMedias(ports, erreurs) as never });
  return { retirer: () => r.cleanupServer(false), erreurs };
};

describe("garde des téléchargements du serveur de rendu", () => {
  beforeEach(() => { recues.length = 0; });
  test("pendant le rendu : média distant refusé par la garde, la cible ne reçoit rien", async () => {
    const g = await poserGarde([serveur.port]);
    await media("/avant.mp4");
    await g.retirer();
    expect([...g.erreurs].join(" ")).toContain("média distant refusé par le bac à sable");
    expect(recues).toEqual([]);
  });

  test("après la fin du rendu (garde retirée) : requête tardive refusée, la cible ne reçoit rien", async () => {
    const g = await poserGarde([serveur.port]);
    await g.retirer();
    await media("/proxy.mp4");
    await Bun.sleep(300);
    expect(recues).toEqual([]);
  });

  test("sans aucune garde posée : refusé aussi (échec fermé)", async () => {
    await media("/sans-garde.mp4");
    await Bun.sleep(300);
    expect(recues).toEqual([]);
  });

  test("garde gardée tant qu'un téléchargement autorisé est en vol ; la requête qui arrive entre-temps est jugée", async () => {
    // Garde qui autorise la cible (comme un fichier du film) : un téléchargement lent part.
    const g = await poserGarde([serveur.port, cible.port]);
    const lent = media("/lente.mp4");
    await Bun.sleep(300);
    const retrait = g.retirer();
    await Bun.sleep(100);
    expect(downloadMap.downloadListeners.length).toBe(1); // pas retirée : un téléchargement est en vol
    await lent;
    await retrait;
    expect(downloadMap.downloadListeners.length).toBe(0);
    // Après le retrait, plus rien ne part.
    await media("/apres-lente.mp4");
    await Bun.sleep(300);
    expect(recues).toEqual(["GET /lente.mp4"]);
  });

  test("redirection d'un serveur autorisé vers la cible : refusée, la cible ne reçoit rien", async () => {
    // Serveur autorisé par la garde (comme un fichier du film) qui renvoie vers un serveur non autorisé.
    const relais = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => Response.redirect(`http://127.0.0.1:${cible.port}/redirigee.mp4`, 302) });
    try {
      const g = await poserGarde([serveur.port, relais.port]);
      const statut = await fetch(`http://127.0.0.1:${serveur.port}/proxy?src=${encodeURIComponent(`http://127.0.0.1:${relais.port}/video.mp4`)}&time=0&transparent=false&toneMapped=false`).then((r) => r.status, () => 0);
      await g.retirer();
      await Bun.sleep(300);
      expect(recues).toEqual([]);
      expect(statut).not.toBe(200);
    } finally {
      relais.stop(true);
    }
  });
});
