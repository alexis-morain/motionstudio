// Studio web sans service (le cas du visiteur) : chaque écran ne montre que ce qui est vrai dans le navigateur, ou rien.
// Ni « Images générées », « Plans générés », musique Lyria, ni outils de bureau (treg, whisper-cli, ffmpeg, yt-dlp), ni
// plafonds vides, ni serveur MCP, ni « Motion-Studio/.env » ou voix du Mac. Avec un service branché, les médias générés
// reviennent. Aucun appel au service, aucune clé.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
let vite: ReturnType<typeof servirStudioWeb>;
let navigateur: Browser;

beforeAll(async () => {
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome" });
}, 180_000);
afterAll(async () => { vite?.kill(); await Promise.race([navigateur?.close(), Bun.sleep(15_000)]); }, 30_000);

async function page(): Promise<Page> {
  const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" })).newPage();
  await p.goto(STUDIO);
  await p.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
  return p;
}
const texte = async (p: Page, hash: string, attente: string) => {
  await p.goto(`${STUDIO}/${hash}`);
  await p.waitForSelector(attente, { timeout: 15_000 });
  await Bun.sleep(600);
  return p.locator("main, .page").first().innerText();
};
const INTERDITS = /Images générées|Plans générés|Lyria|ELEVENLABS_API_KEY|Motion-Studio\/\.env|Thomas|Voix du Mac|treg|whisper-cli|ffmpeg|yt-dlp|Plafonds par film|Serveur MCP|bun \.|Claude Code/;

describe("studio web sans service", () => {
  test("Médias : ni images ni plans générés, ni musique originale ; sections vides absentes", async () => {
    const p = await page();
    const t = await texte(p, "#/medias", "h1");
    expect(t).not.toMatch(INTERDITS);
    expect(t).not.toContain("Musique originale");
    expect(t).not.toContain("Bruitages");
    const options = await p.locator("select[aria-label] option").allInnerTexts();
    expect(options).toContain("Images apportées");
    expect(options.join("|")).not.toMatch(/générées|générés/);
  }, 60_000);

  test("Réglages : voix, génération et coûts ne disent que le vrai ; pas de section Intégrations", async () => {
    const p = await page();
    const voix = await texte(p, "#/reglages/voix", ".section-reglages");
    expect(voix).toContain("synthétisée dans ce navigateur (Piper)");
    expect(voix).not.toMatch(INTERDITS);
    const gen = await texte(p, "#/reglages/generation", ".section-reglages");
    expect(gen).toContain("tournent dans ce navigateur");
    expect(gen).not.toMatch(INTERDITS);
    expect(gen).not.toMatch(/absent|installé/);
    const couts = await texte(p, "#/reglages/couts", ".section-reglages");
    expect(couts).not.toMatch(INTERDITS);
    const sections = await p.locator(".reglages nav a").allInnerTexts();
    expect(sections).not.toContain("Intégrations");
    expect(sections).toContain("Service (facultatif)");
    expect(sections).toContain("À propos");
    // Adresse tapée à la main : la page retombe sur Général.
    const integrations = await texte(p, "#/reglages/integrations", ".section-reglages");
    expect(integrations).not.toMatch(INTERDITS);
  }, 60_000);

  test("Avec un service branché : les médias générés reviennent dans Médias", async () => {
    const p = await page();
    await p.evaluate(() => (globalThis as unknown as { msWeb: { poserReglageSauvegarde: (r: unknown) => void } }).msWeb.poserReglageSauvegarde({ service: "http://127.0.0.1:9", session: "x" }));
    const t = await texte(p, "#/medias", "h1");
    expect(t).toContain("Musique originale");
    const options = await p.locator("select[aria-label] option").allInnerTexts();
    expect(options).toContain("Images générées");
    expect(options).toContain("Plans générés");
  }, 60_000);
});
