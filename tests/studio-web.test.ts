// Studio web (lot W3), de bout en bout dans Chrome : studio servi en fichiers statiques (vite preview), projets en
// OPFS servis par le service worker, rendu dans la page, export en zip, sauvegarde R2 automatique vers le service
// (Worker appelé dans ce processus, R2 simulé par Miniflare, D1 simulé), puis OPFS effacé et projet revenu de R2.
// Aucun serveur de rendu. Environ 40 s (construction du studio comprise quand ui/ ou src/ a changé).
import { commandeTuer, fermerBorne } from "../src/rendu/navigateur-borne";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rendreDansLaPage } from "../src/rendu/rendre-web";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { clientHttp, empreinte } from "../src/stockage/sauvegarde";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { lireZip } from "../src/stockage/zip";
import { filmCourt, TEXTE_ACCROCHE } from "./aides/film-court";
import { codePiege, ouvrirCible, SECRET } from "./aides/scenes-piegees";
import { mesurer } from "../src/rendu/son";
import { preparerFilm } from "../src/film/preparation";
import { dureeFilmImages } from "../src/film/schema";

const RACINE = join(import.meta.dir, "..");
// Port libre tiré au lancement : un vite preview resté d'une série interrompue gardait 4329 et servait l'ancien studio.
const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
let vite: ReturnType<typeof servirStudioWeb>;
let service: ReturnType<typeof Bun.spawn>;
let navigateur: Browser;
let page: Page;
let session = "";
let adresseService = "";
let zipProjet: Blob;
const zips: Record<string, Blob> = {};
let cible: ReturnType<typeof ouvrirCible>;

const MARQUE = `--ms-rendu=${crypto.randomUUID()}`;

beforeAll(async () => {
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  // Service simulé dans un processus à part (tests/aides/service-simule.ts) : en suite complète, l'arrêt d'un autre
  // serveur Bun du même processus l'emportait.
  service = Bun.spawn(["bun", join(import.meta.dir, "aides/service-simule.ts"), STUDIO], { stdout: "pipe", stderr: "ignore" });
  const lecteur = service.stdout.getReader();
  let ligne = "";
  while (!ligne.includes("\n")) { const { value, done } = await lecteur.read(); if (done) break; ligne += new TextDecoder().decode(value); }
  lecteur.releaseLock();
  ({ adresse: adresseService, session } = JSON.parse(ligne.split("\n")[0]) as { adresse: string; session: string });
  // Le projet à importer : le film court, exporté en zip comme le ferait l'app de bureau.
  const parent = mkdtempSync(join(tmpdir(), "ms-studio-web-"));
  filmCourt(join(parent, "film-court"));
  zipProjet = await exporterProjet(stockageDisque(parent), "film-court");
  // Projets avec une scène libre (retours du checker) : saine, et piégées (OPFS et stockage local, navigation du cadre
  // vers la cible, message de fin forgé, boucle infinie).
  cible = ouvrirCible();
  const scenes: Record<string, string> = {
    "film-libre": readFileSync(join(import.meta.dir, "fixtures/scenes-studio-web/saine.tsx"), "utf8"),
    "film-piege": readFileSync(join(import.meta.dir, "fixtures/scenes-studio-web/donnees-du-studio.tsx"), "utf8"),
    "film-forge": readFileSync(join(import.meta.dir, "fixtures/scenes-studio-web/forge.tsx"), "utf8"),
    "film-nav": codePiege("navigation-cible", cible.adresse),
    "film-boucle": codePiege("boucle-infinie", cible.adresse),
  };
  for (const [nom, code] of Object.entries(scenes)) {
    const d = filmCourt(join(parent, nom));
    mkdirSync(join(d, "libres"), { recursive: true });
    writeFileSync(join(d, "libres/scene.tsx"), code);
    const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    sb.scenes.splice(1, 0, { type: "libre", duree: 2.5, intention: "scène libre de l'essai du studio web", props: { titre: SECRET }, fichier: "libres/scene.tsx" });
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
    zips[nom] = await exporterProjet(stockageDisque(parent), nom);
  }
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  // Isolation des sites remise (Playwright la coupe) : un cadre qui boucle ne fige pas la page du studio, comme dans
  // Chrome par défaut (tests/studio-cadre.test.ts).
  navigateur = await chromium.launch({ channel: "chrome", ignoreDefaultArgs: ["--disable-site-isolation-trials"],
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--site-per-process", "--enable-features=IsolateSandboxedIframes", "--renderer-process-limit=64", MARQUE] });
  page = await (await navigateur.newContext({ acceptDownloads: true, locale: "fr-FR" })).newPage();
}, 180_000);

// Fermeture bornée (série complète du 9/12 : après la scène qui boucle, navigateur.close() ne rendait pas la main et le
// crochet dépassait 30 s) : au-delà de 10 s, le Chrome de ce test, marqué sur sa ligne de commande, est tué.
afterAll(async () => {
  if (navigateur) await fermerBorne({ fermer: () => navigateur.close(), tuer: async () => { Bun.spawnSync(commandeTuer(MARQUE)); } });
  vite?.kill();
  service?.kill();
  await service?.exited;
  cible?.fermer();
}, 30_000);

// Importe un projet en zip, ouvre l'export et lance le rendu ; rend le texte du bandeau (réussite ou échec).
async function importerEtRendre(nom: string, maximale = false, delai = 120_000): Promise<string> {
  await page.goto(`${STUDIO}/#/`);
  await page.waitForSelector("input[type=file][accept*=zip]", { state: "attached", timeout: 60_000 });
  await page.setInputFiles("input[type=file][accept*=zip]", { name: `${nom}.zip`, mimeType: "application/zip", buffer: Buffer.from(await zips[nom].arrayBuffer()) });
  await page.waitForURL(new RegExp(`#/${nom}$`), { timeout: 60_000 });
  await page.waitForSelector(".actions-studio button.principal", { timeout: 60_000 });
  await page.click(".actions-studio button.principal");
  // Qualité maximale : proposée dans Chrome, jamais cochée d'office.
  const caseMax = page.locator("label:has-text('Qualité maximale') input");
  expect(await caseMax.isEnabled()).toBe(true);
  expect(await caseMax.isChecked()).toBe(false);
  if (maximale) await caseMax.check();
  await page.click("button:has-text('Rendre le MP4')");
  await page.waitForSelector(".bandeau", { timeout: delai });
  return (await page.locator(".bandeau").innerText()).replace(/\nFermer$/, "");
}

const etatSauvegarde = () => page.evaluate(() => (globalThis as { msSauvegarde?: { etat: string; message?: string } }).msSauvegarde ?? null);

describe("studio web dans Chrome", () => {
  test("ouvre, importe un projet, le modifie, le rend dans la page, l'exporte ; sauvegarde R2 et retour après effacement", async () => {
    const consoleNav: string[] = [];
    page.on("pageerror", (e) => consoleNav.push(String(e)));
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 60_000 });
    // Sauvegarde réglée (adresse du service, session de la connexion par lien).
    await page.evaluate(({ service, session }) => (globalThis as unknown as { msWeb: { poserReglageSauvegarde: (r: unknown) => void } }).msWeb.poserReglageSauvegarde({ service, session }),
      { service: adresseService, session });

    // Import du zip : le projet s'ouvre.
    await page.setInputFiles('input[type=file][accept*=zip]', { name: "film-court.zip", mimeType: "application/zip", buffer: Buffer.from(await zipProjet.arrayBuffer()) });
    await page.waitForURL(/#\/film-court$/, { timeout: 60_000 });
    await page.waitForSelector(`input[value="${TEXTE_ACCROCHE}"]`, { timeout: 60_000 });

    // Modification dans l'éditeur, enregistrée (PUT par le service worker, dans OPFS).
    await page.fill(`input[value="${TEXTE_ACCROCHE}"]`, "Modifié dans le navigateur");
    await page.click("button:has-text('Enregistrer')");
    await page.waitForSelector(".etat-enregistre", { timeout: 60_000 });

    // Rendu dans la page.
    await page.click(".actions-studio button.principal");
    await page.click("button:has-text('Rendre le MP4')");
    await page.waitForSelector("text=Film rendu dans la page et enregistré.", { timeout: 120_000 });
    const video = await page.evaluate(async () => { const r = await fetch("/media/film-court/film.mp4"); return { ok: r.ok, octets: (await r.arrayBuffer()).byteLength }; });
    expect(video.ok).toBe(true);
    expect(video.octets).toBeGreaterThan(20_000);

    // Export du projet : film rendu et storyboard modifié dedans.
    const [telechargement] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Exporter le projet')")]);
    const zip = await lireZip(new Blob([readFileSync((await telechargement.path())!)]));
    const fichiers = Object.fromEntries(zip.map((e) => [e.chemin, e.donnees]));
    expect(Object.keys(fichiers).sort()).toEqual(expect.arrayContaining(["film.mp4", "rendu.json", "storyboard.json", "STORYBOARD.md", "voix/01.wav", "polices/figtree.woff2"]));
    expect(new TextDecoder().decode(fichiers["storyboard.json"])).toContain("Modifié dans le navigateur");
    const mp4 = join(mkdtempSync(join(tmpdir(), "ms-studio-web-")), "film.mp4");
    await Bun.write(mp4, fichiers["film.mp4"]);
    const p = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames", "-of", "json", mp4]).stdout.toString()).streams;
    const images = dureeFilmImages(preparerFilm(JSON.parse(new TextDecoder().decode(fichiers["storyboard.json"]))).film);
    expect(p.find((x: { codec_type: string }) => x.codec_type === "video")).toMatchObject({ width: 1920, height: 1080, nb_read_frames: String(images) });
    const son = mesurer(mp4)!;
    expect(Math.abs(son.integre + 15)).toBeLessThanOrEqual(1);
    expect(son.crete).toBeLessThan(-3);

    // Sauvegarde automatique : le projet est dans R2, fichier pour fichier.
    // Attente sur l'état de la sauvegarde, pas sur une durée : à jour, et le film rendu arrivé dans R2 (une sauvegarde
    // antérieure, celle de l'import, peut avoir fini avant celle du rendu).
    const client = clientHttp(adresseService, session);
    const attendu = await empreinte(new Blob([fichiers["film.mp4"]]));
    let manifeste = await client.manifeste("film-court");
    for (const fin = Date.now() + 60_000; manifeste["film.mp4"]?.empreinte !== attendu && Date.now() < fin; manifeste = await client.manifeste("film-court")) {
      await page.waitForFunction(() => ["a-jour", "erreur"].includes((globalThis as { msSauvegarde?: { etat: string } }).msSauvegarde?.etat ?? ""), null, { timeout: 60_000 });
      if ((await etatSauvegarde())?.etat === "erreur") break;
      await Bun.sleep(250);
    }
    await page.waitForFunction(() => ["a-jour", "erreur"].includes((globalThis as { msSauvegarde?: { etat: string } }).msSauvegarde?.etat ?? ""), null, { timeout: 60_000 });
    expect(await etatSauvegarde()).toMatchObject({ etat: "a-jour" });
    manifeste = await client.manifeste("film-court");
    expect(manifeste["film.mp4"].empreinte).toBe(await empreinte(new Blob([fichiers["film.mp4"]])));
    expect(manifeste["storyboard.json"].empreinte).toBe(await empreinte(new Blob([fichiers["storyboard.json"]])));

    // OPFS effacé à la main (comme Safari après 7 jours) : au rechargement, le projet revient de R2 sans perte.
    await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry("projets", { recursive: true }); });
    expect(await page.evaluate(async () => (await fetch("/api/films")).json())).toEqual([]);
    await page.goto(`${STUDIO}/#/`);
    await page.reload();
    await page.waitForSelector(".carte-projet", { timeout: 60_000 });
    const revenus = await page.evaluate(async () => {
      const d = await (await fetch("/api/films/film-court")).json();
      const octets = new Uint8Array(await (await fetch("/media/film-court/film.mp4")).arrayBuffer());
      const h = await crypto.subtle.digest("SHA-256", octets);
      return { phrase: d.storyboard.scenes[0].lignes[0], film: [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join(""), versions: d.versions.length };
    });
    expect(revenus).toEqual({ phrase: "Modifié dans le navigateur", film: manifeste["film.mp4"].empreinte, versions: 1 });
    expect(consoleNav).toEqual([]);

    // Même projet rendu par `ms rendre --moteur web` (page de rendu pilotée) : même film, image pour image. En dernier :
    // en suite complète, l'arrêt du serveur de ce rendu a emporté le service simulé du même processus (Bun, 8/12).
    const dossierCli = join(mkdtempSync(join(tmpdir(), "ms-cli-")), "film-court");
    for (const e of zip) { mkdirSync(join(dossierCli, e.chemin, ".."), { recursive: true }); writeFileSync(join(dossierCli, e.chemin), e.donnees); }
    const cli = await rendreDansLaPage(dossierCli, { qualite: "1080p" });
    if (!cli.bilan.ok) console.error("rendu --moteur web en échec :", JSON.stringify(cli.bilan).slice(0, 2000));
    expect(cli.bilan.ok).toBe(true);
    writeFileSync(join(dossierCli, "cli.mp4"), cli.fichier!);
    const psnr = Bun.spawnSync(["ffmpeg", "-v", "info", "-i", join(dossierCli, "cli.mp4"), "-i", mp4, "-lavfi", "psnr", "-f", "null", "-"]).stderr.toString();
    const moyenne = Number(/average:(inf|[\d.]+)/.exec(psnr)?.[1].replace("inf", "100"));
    expect(moyenne).toBeGreaterThanOrEqual(40);
    console.log(`studio web contre ms rendre --moteur web : PSNR moyen ${moyenne} dB`);

  }, 240_000);

  // Studio web libre : aucun filigrane, aucune limite, aucun appel à /v1/forfait. Avant les scènes piégées (la scène qui
  // boucle peut occuper un moment le processus des cadres du même site).
  const encreDuCoin = (mp4: string, t: number, l: number, h: number) => {
    const img = Bun.spawnSync(["ffmpeg", "-v", "error", "-ss", String(t), "-i", mp4, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout;
    let sombres = 0, total = 0;
    for (let y = 0; y < Math.round(h * 0.09); y++) for (let x = l - Math.round(h * 0.25); x < l; x++) { total++; if (img[y * l + x] < 110) sombres++; }
    return sombres / total;
  };
  test("le studio web rend sans filigrane et sans interroger /v1/forfait ; la qualité maximale n'est pas refusée", async () => {
    const requetes: string[] = [];
    const noter = (r: { url: () => string }) => requetes.push(r.url());
    page.on("request", noter);
    try {
      await page.goto(`${STUDIO}/#/film-court`);
      await page.waitForSelector(".actions-studio button.principal", { timeout: 60_000 });
      await page.click(".actions-studio button.principal");
      await page.click("button:has-text('Rendre le MP4')");
      await page.waitForSelector(".bandeau", { timeout: 120_000 });
      expect(await page.locator(".bandeau").innerText()).toContain("Film rendu dans la page et enregistré.");
      const fiche = await page.evaluate(async () => (await (await fetch("/media/film-court/rendu.json")).json()));
      expect(fiche.forfait).toBeUndefined(); // plus de forfait noté (phase 2 du projet libre)
      const mp4 = join(mkdtempSync(join(tmpdir(), "ms-studio-web-")), "libre.mp4");
      await Bun.write(mp4, await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch("/media/film-court/film.mp4")).arrayBuffer()))).then((o) => new Uint8Array(o)));
      const p = JSON.parse(Bun.spawnSync(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", mp4]).stdout.toString()).streams[0];
      // Coin haut droit de la première scène (fond blanc) : pas d'encre, donc pas de pastille.
      expect(encreDuCoin(mp4, 1.2, p.width, p.height)).toBeLessThan(0.01);
      expect(requetes.filter((u) => /\/v1\/forfait/.test(u))).toEqual([]);
    } finally { page.off("request", noter); }
  }, 240_000);

  test("scènes libres : rendues dans un cadre isolé ; une scène piégée ne lit ni OPFS ni le stockage local", async () => {
    const consoleCadre: string[] = [];
    page.on("console", (m) => consoleCadre.push(m.text()));
    // Données que la scène piégée chercherait : réglage de la sauvegarde (session) et projets en OPFS.
    expect(await page.evaluate(() => localStorage.getItem("ms-sauvegarde"))).toContain(session);

    const sain = await importerEtRendre("film-libre", true);
    expect(sain).toContain("Film rendu dans la page et enregistré.");
    // Rendu en qualité maximale dans le cadre isolé : capture HTML-in-canvas notée dans la fiche du rendu.
    expect(await page.evaluate(async () => (await (await fetch("/media/film-libre/rendu.json")).json()).captureHtml)).toBe(true);
    expect(consoleCadre.some((l) => l.includes("HTML-in-canvas (drawElementImage)"))).toBe(true);
    expect(await page.evaluate(async () => (await fetch("/media/film-libre/film.mp4")).ok)).toBe(true);

    const piege = await importerEtRendre("film-piege");
    console.log(`scène piégée : ${piege}`);
    expect(piege).toContain("scène libre arrêtée par le bac à sable");
    expect(piege).toMatch(/stockage local (refusé|sans données du studio)/);
    expect(piege).not.toContain("ÉVASION");
    expect(piege).not.toContain(session);
    expect(piege).not.toContain("film-court");
    expect(await page.evaluate(async () => (await fetch("/media/film-piege/film.mp4")).ok)).toBe(false);
  }, 240_000);

  // Second retour du checker : navigation du cadre, fin forgée, rendu sans fin.
  test("navigation du cadre de rendu vers la cible : bloquée, rien reçu, rendu en échec clair", async () => {
    const r = await importerEtRendre("film-nav");
    console.log(`navigation : ${r}`);
    expect(r).toMatch(/navigation du cadre de rendu bloquée|le cadre de rendu a quitté sa page/);
    await Bun.sleep(500);
    expect(cible.recues).toEqual([]);
    expect(await page.evaluate(async () => (await fetch("/media/film-nav/film.mp4")).ok)).toBe(false);
  }, 180_000);

  test("message « fini » forgé par la scène : ignoré, seul le vrai rendu est enregistré", async () => {
    const r = await importerEtRendre("film-forge");
    expect(r).toContain("Film rendu dans la page et enregistré.");
    const debut = await page.evaluate(async () => {
      const o = new Uint8Array(await (await fetch("/media/film-forge/film.mp4")).arrayBuffer());
      return { taille: o.length, ftyp: String.fromCharCode(...o.slice(4, 8)) };
    });
    expect(debut.ftyp).toBe("ftyp");
    expect(debut.taille).toBeGreaterThan(20_000);
  }, 180_000);

  test("scène qui boucle : le rendu s'arrête au délai sans progression, cadre retiré, studio vivant", async () => {
    const r = await importerEtRendre("film-boucle", false, 120_000);
    console.log(`boucle : ${r}`);
    expect(r).toMatch(/rendu sans progression depuis \d+ s/);
    expect(await page.$("iframe[title='rendu isolé']")).toBeNull();
    expect(await page.evaluate(() => 1 + 1)).toBe(2);
  }, 180_000);
});
