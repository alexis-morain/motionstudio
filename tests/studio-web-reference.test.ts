// Lot W8, de bout en bout dans Chrome : film de référence par lien dans le studio web. Le service (Worker dans ce
// processus, D1 simulé, R2 en mémoire) a un faux conteneur qui rend une vraie vidéo à trois plans (rouge, bleu, vert) ;
// la page copie la vidéo dans OPFS, détecte les plans avec un <video> et un canvas, joint les trois images clés à l'appel
// « fiche » (faux Anthropic) et écrit la fiche. Puis un lien refusé (message avec l'import d'un fichier) et l'import d'un
// fichier. Sans compte ni dépense ; le vrai conteneur est essayé à part (docs/sessions/lot-w8.md).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import type { Telechargement } from "../service/src/reference";
import type { Env } from "../service/src/config";
import { messageFactice } from "../service/scripts/reponses-films";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { messageEchec } from "../src/reference/echecs";
import { fauxAnthropic, poserCleFausse } from "./aides/cle-fausse";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { filmCourt } from "./aides/film-court";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-reference-"));
const VIDEO = join(dossier, "trois-plans.mp4");
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.serve>;
let anthropic: ReturnType<typeof fauxAnthropic>;
let adresseService = "";
let session = "";
let navigateur: Browser;
let page: Page;
let zip: Blob;
let video: Uint8Array;
const db = d1Simule();
const imagesFiche: number[] = [];

const promptDe = (corps: { messages: { content: { type: string; text?: string }[] }[] }) => corps.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

beforeAll(async () => {
  process.env.MS_ESSAIS = "1";
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  // Trois plans de 3 s : rouge, bleu, vert (coupes à 3 s et 6 s), H.264 comme une vidéo téléchargée par yt-dlp.
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=red:s=640x360:d=3:r=25", "-f", "lavfi", "-i", "color=c=blue:s=640x360:d=3:r=25", "-f", "lavfi", "-i", "color=c=green:s=640x360:d=3:r=25",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "25", VIDEO]);
  if (r.exitCode !== 0) throw new Error(`ffmpeg : ${r.stderr.toString()}`);
  video = new Uint8Array(readFileSync(VIDEO));
  anthropic = fauxAnthropic((corps) => {
    if (promptDe(corps).startsWith("Tu analyses une vidéo de référence")) imagesFiche.push(corps.messages[0].content.filter((b) => b.type === "image").length);
  });
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    if (!url.startsWith("http://127.0.0.1:8788")) return fetch(u as string, init);
    const corps = JSON.parse(String(init!.body));
    if (promptDe(corps).startsWith("Tu analyses une vidéo de référence")) imagesFiche.push(corps.messages[0].content.filter((b: { type: string }) => b.type === "image").length);
    return Response.json(messageFactice(corps.model, promptDe(corps)));
  }) as unknown as typeof fetch;
  const telechargerReference = async (_e: Env, url: string): Promise<Telechargement> => {
    if (url.includes("bloque")) return { ok: false, echec: { sortie: "ERROR: [youtube] abc: Sign in to confirm you're not a bot.", code: 1, delai: false } };
    return { ok: true, corps: new Blob([video]).stream() as ReadableStream<Uint8Array>, taille: video.byteLength, duree: 9 };
  };
  const env: Env = { DB: db, ENV: "local", ANTHROPIC_URL: "http://127.0.0.1:8788/v1/messages", STUDIO_ORIGINES: STUDIO, CREDITS_OFFERTS: "0", ETUDES: r2Memoire() as unknown as R2Bucket };
  const worker = creerService(f, { telechargerReference });
  service = Bun.serve({ hostname: "127.0.0.1", port: 0, maxRequestBodySize: 50 * 1024 * 1024, idleTimeout: 120, fetch: (req) => worker.fetch(req, env) });
  adresseService = `http://127.0.0.1:${service.port}`;
  const post = (c: string, corps: unknown) => fetch(`${adresseService}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  await post("/v1/connexion", { email: "ref@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  session = (await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string }).session;
  await crediter(db, "ref@exemple.fr", 20, "depart");
  filmCourt(join(dossier, "film-ref"));
  zip = await exporterProjet(stockageDisque(dossier), "film-ref");
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" })).newPage();
}, 300_000);

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  delete process.env.MS_ESSAIS;
  vite?.kill();
  service?.stop(true);
  anthropic?.stop(true);
  await borne(navigateur?.close(), 15_000);
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 30_000);

const lire = (chemin: string) => page.evaluate(async (c) => { const r = await fetch(c); return r.ok ? r.text() : null; }, chemin);
const taille = (chemin: string) => page.evaluate(async (c) => { const r = await fetch(c); return r.ok ? (await r.arrayBuffer()).byteLength : 0; }, chemin);

describe("studio web : film de référence par lien", () => {
  test("lien → service (faux conteneur) → OPFS → plans par la page → fiche ; lien refusé ; fichier importé", async () => {
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    await page.evaluate(({ service, session }) => (globalThis as unknown as { msWeb: { poserReglageSauvegarde: (r: unknown) => void } }).msWeb.poserReglageSauvegarde({ service, session }),
      { service: adresseService, session });
    await poserCleFausse(page, STUDIO, anthropic.port);
    await page.goto(STUDIO);
    await page.setInputFiles("input[type=file][accept*=zip]", { name: "film-ref.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) });
    await page.waitForURL(/#\/film-ref$/, { timeout: 15_000 });
    await page.waitForSelector(".actions-studio", { timeout: 30_000 });
    await page.click("[role=tab]:has-text('Médias')");

    // 1. Le lien : yt-dlp (faux conteneur) → R2 → OPFS → trois plans → fiche.
    await page.fill("input[aria-label='Lien de la vidéo de référence']", "https://exemple.fr/ok.mp4");
    await page.click("button:has-text('Analyser')");
    await page.waitForSelector("text=Fini : référence.", { timeout: 120_000 }).catch(async (e) => {
      console.error("référence non finie :", await page.locator(".bandeau").allInnerTexts(), (await lire("/api/films/film-ref")));
      throw e;
    });
    expect(await taille("/media/film-ref/reference/reference.mp4")).toBe(video.byteLength);
    const fiche = JSON.parse((await lire("/media/film-ref/reference/fiche.json"))!) as { plans: { debut: number; fin: number; description: string }[] };
    expect(fiche.plans.length).toBe(3);
    expect(fiche.plans[1].debut).toBeGreaterThan(2.5);
    expect(fiche.plans[1].debut).toBeLessThan(3.5);
    expect(fiche.plans[2].debut).toBeGreaterThan(5.5);
    expect(fiche.plans[2].debut).toBeLessThan(6.5);
    expect(fiche.plans[2].fin).toBeCloseTo(9, 0);
    for (const i of [1, 2, 3]) expect(await taille(`/media/film-ref/reference/images/plan-${i}.jpg`)).toBeGreaterThan(300);
    expect(imagesFiche).toEqual([3]); // les trois images clés partent avec l'appel « fiche »
    expect(await lire("/media/film-ref/reference/reference.md")).toContain("Plan 3 de la référence");
    const d = await page.evaluate(async () => (await fetch("/api/films/film-ref")).json());
    expect(d.reference.video).toBe("reference/reference.mp4");
    expect(d.reference.fiche).toContain("# Fiche de référence");
    // La fiche est écrite avec la clé du visiteur : le service n'a fait que télécharger la vidéo, rien débité.
    expect(db.sqlite.query("SELECT solde FROM comptes WHERE email = 'ref@exemple.fr'").get()).toEqual({ solde: 20 });
    expect(db.sqlite.query("SELECT etat, credits FROM appels WHERE route = 'reference'").all()).toEqual([{ etat: "fait", credits: 0 }]);
    await page.click(".bandeau button:has-text('Fermer')").catch(() => {});

    // 2. Un lien refusé : le message nomme le site et propose le fichier.
    await page.fill("input[aria-label='Lien de la vidéo de référence']", "https://exemple.fr/bloque");
    await page.click("button:has-text('Analyser')");
    await page.waitForSelector("text=Importe plutôt le fichier de la vidéo", { timeout: 60_000 });
    expect(await page.locator(".bandeau").first().innerText()).toContain(messageEchec("bloque", "exemple.fr").slice(0, 60));
    await page.click(".bandeau button:has-text('Fermer')").catch(() => {});

    // 3. Le repli : un fichier importé, mêmes plans, même fiche.
    await page.setInputFiles("label:has-text('Importer un fichier vidéo') input", { name: "ma-video.mp4", mimeType: "video/mp4", buffer: Buffer.from(video) });
    await page.waitForFunction(() => document.body.innerText.includes("Fini : référence."), null, { timeout: 120_000 }).catch(async (e) => {
      console.error("import non fini :", await page.locator(".bandeau").allInnerTexts(), (await lire("/media/film-ref/travail.log")), erreurs);
      throw e;
    });
    const fiche2 = JSON.parse((await lire("/media/film-ref/reference/fiche.json"))!) as { plans: unknown[] };
    expect(fiche2.plans.length).toBe(3);
    expect(imagesFiche).toEqual([3, 3]);
    expect(erreurs).toEqual([]);
  }, 400_000);
});
