// Dépenses du film dans l'en-tête, joué dans Chrome : studio local (clé API, FR) puis studio web (OPFS, EN). Dépensé et
// plafond visibles, réglage gardé, panneau dans l'écran à 1440 et 390 px. Aucun appel à un modèle. Captures dans
// MS_CAPTURES=<dossier> si donné.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { construireUi } from "../scripts/serveur";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { creerApi } from "../src/serveur/api";
import { stockageDisque } from "../src/stockage/disque";
import { exporterProjet } from "../src/stockage/projets";
import { filmAnglais } from "./aides/film-anglais";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const COUTS = JSON.stringify({ postes: [{ date: "2026-12-23T10:00:00.000Z", quoi: "storyboard", poste: "claude", fournisseur: "anthropic", cout: 1.87, devise: "USD", appelPaye: "a" }] });
const captures = process.env.MS_CAPTURES;
const env = { MS_CLAUDE: process.env.MS_CLAUDE, MS_CLE_ANTHROPIC: process.env.MS_CLE_ANTHROPIC };
let films: string, zip: Blob, navigateur: Browser;
let serveur: ReturnType<typeof Bun.serve>;
let vite: ReturnType<typeof servirStudioWeb>;

beforeAll(async () => {
  construireUi();
  construireStudioWeb({ siBesoin: true });
  if (captures) mkdirSync(captures, { recursive: true });
  films = mkdtempSync(join(tmpdir(), "ms-depenses-"));
  filmAnglais(join(films, "bright-desk"));
  zip = await exporterProjet(stockageDisque(films), "bright-desk");
  writeFileSync(join(films, "bright-desk", "couts.json"), COUTS);
  process.env.MS_CLAUDE = "cle";
  process.env.MS_CLE_ANTHROPIC = "cle-factice";
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: creerApi({ racine: films, ui: join(import.meta.dir, "../ui/dist"), jeton: "jeton-des-depenses-0001", lancer: () => {} }) });
  vite = servirStudioWeb(PORT);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}`)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome" });
}, 240_000);
afterAll(async () => {
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await Promise.race([navigateur?.close(), Bun.sleep(10_000)]);
  vite?.kill();
  await serveur?.stop(true);
}, 30_000);

async function verifier(page: Page, nom: string, texte: { bouton: string; regle: string; enregistrer: string }) {
  const bouton = page.locator(".depenses-bouton");
  await bouton.waitFor({ timeout: 15_000 });
  expect((await bouton.innerText()).replace(/\s/g, " ")).toBe(texte.bouton);
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    if (captures) await page.screenshot({ path: join(captures, `${nom}-${width}.png`) });
    await bouton.click();
    const b = (await page.locator(".depenses-panneau").boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    // Rien ne passe devant le panneau.
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".depenses-panneau"), [b.x + b.width / 2, b.y + b.height - 6])).toBe(true);
    if (captures) await page.screenshot({ path: join(captures, `${nom}-${width}-ouvert.png`) });
    await page.keyboard.press("Escape");
    expect(await page.locator(".depenses-panneau").count()).toBe(0);
  }
  await bouton.click();
  await page.fill(".depenses-panneau input", "5");
  await page.click(`.depenses-panneau button:has-text('${texte.enregistrer}')`);
  await page.waitForSelector(".depenses-panneau", { state: "detached" });
  await page.reload();
  await bouton.waitFor();
  expect((await bouton.innerText()).replace(/\s/g, " ")).toBe(texte.regle);
}

test("studio local, en français", async () => {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" })).newPage();
  await page.goto(`http://127.0.0.1:${serveur.port}/#/bright-desk`);
  await verifier(page, "local-fr", { bouton: "IA : 1,87 $ sur 2,00 $", regle: "IA : 1,87 $ sur 5,00 $", enregistrer: "Enregistrer" });
  expect(JSON.parse(readFileSync(join(films, "bright-desk", "projet.json"), "utf8")).plafondModele).toBe(5);
}, 90_000);

test("studio web, en anglais", async () => {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" })).newPage();
  const base = `http://127.0.0.1:${PORT}/`;
  await page.goto(base);
  await page.waitForSelector(".accueil", { timeout: 30_000 });
  await page.setInputFiles("input[type=file][accept*=zip]", { name: "bright-desk.zip", mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()) });
  await page.waitForURL(/#\/bright-desk$/, { timeout: 15_000 });
  await page.evaluate(async (texte) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("projets")).getDirectoryHandle("bright-desk");
    const f = await (await d.getFileHandle("couts.json", { create: true })).createWritable();
    await f.write(texte); await f.close();
  }, COUTS);
  await page.reload();
  await verifier(page, "web-en", { bouton: "AI: $1.87 of $2.00", regle: "AI: $1.87 of $5.00", enregistrer: "Save" });
}, 120_000);
