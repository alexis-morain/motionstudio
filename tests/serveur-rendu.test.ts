// Serveur de rendu de Remotion, corrigé par patches/@remotion%2Frenderer@4.0.549.patch (lot 0.4, retour du checker) :
// une requête /proxy mal formée (sans « time ») ne lève plus d'erreur dans le gestionnaire (fatale sous Node), et
// une page absente ne montre plus le chemin du dossier temporaire du bundle.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RenderInternals } from "@remotion/renderer";

let dossier: string;
let serveur: { port: number; close: () => Promise<void> };
const erreurs: unknown[] = [];
const noter = (e: unknown) => { erreurs.push(e); };

beforeAll(async () => {
  dossier = mkdtempSync(join(tmpdir(), "ms-serveur-rendu-"));
  writeFileSync(join(dossier, "index.html"), "<p>ok</p>");
  process.on("uncaughtException", noter);
  serveur = await RenderInternals.serveStatic(dossier, {
    port: null, downloadMap: RenderInternals.makeDownloadMap(48000), remotionRoot: dossier, offthreadVideoThreads: 1,
    logLevel: "error", indent: false, offthreadVideoCacheSizeInBytes: null, binariesDirectory: null, forceIPv4: false,
  });
});
afterAll(async () => {
  await serveur?.close();
  process.off("uncaughtException", noter);
});

const lire = async (chemin: string) => {
  const r = await fetch(`http://127.0.0.1:${serveur.port}${chemin}`);
  return { statut: r.status, texte: await r.text() };
};

test("/proxy mal formé : réponse 400, aucune erreur non gérée dans le processus", async () => {
  for (const chemin of ["/proxy?src=x", "/proxy?time=1", "/proxy", "/proxy?src=x&time=1"]) {
    const r = await lire(chemin);
    expect(r.statut, chemin).toBe(400);
    expect(r.texte).not.toContain(dossier);
  }
  await Bun.sleep(50);
  expect(erreurs).toEqual([]);
});

test("page absente : 404 sans le chemin du dossier du bundle", async () => {
  const r = await lire("/absent.png");
  expect(r.statut).toBe(404);
  expect(r.texte).not.toContain(dossier);
  expect(r.texte).not.toContain(tmpdir());
  expect((await lire("/index.html")).statut).toBe(200);
});
