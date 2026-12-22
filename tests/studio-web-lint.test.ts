// Finitions web, de bout en bout dans Chrome : contrôle de mise en page du studio web, fait par la sonde dans le cadre
// de rendu isolé. (1) Storyboard d'un film sans site : le premier storyboard du faux Anthropic déborde, il est refusé
// et renvoyé à Claude avec le défaut ; le second passe ; lint.json à jour. (2) Storyboard qui déborde enregistré à la
// main : le bouton « Contrôler » montre le défaut sur la scène ; le rendu dans la page passe avec un avertissement
// (rendu.json › miseEnPage). (3) Police de la charte du sujet (Cormorant Garamond, servie à la place de Google Fonts par
// une route de Playwright) : téléchargée dans le projet, chargée par l'aperçu du studio, vue sur l'image rendue
// (comparée au même film en Figtree). Mode « clé du client » contre un faux Anthropic local : sans compte ni dépense.
import { attendreCleGardee } from "./aides/cle-fausse";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { CHARTE_FACTICE, CORS_ANTHROPIC, messageFactice } from "../service/scripts/reponses-films";

const POLICE = readFileSync(join(import.meta.dir, "fixtures/polices/cormorant-garamond-400.woff2"));
// Comme la vraie feuille de Google pour une famille variable : un bloc par graisse demandée, le même fichier.
const CSS_GOOGLE = [400, 700, 900].map((g) => `/* latin */\n@font-face { font-family: 'Cormorant Garamond'; font-style: normal; font-weight: ${g}; src: url(https://fonts.gstatic.com/s/cormorantgaramond/test.woff2) format('woff2'); }\n`).join("");
const dossier = mkdtempSync(join(tmpdir(), "ms-studio-web-lint-"));

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const CLE = "sk-ant-api03-" + "l".repeat(95);
const LONG = "Uneligneinsécablebientroplonguepourtenirdanslacolonneprévue";
// Storyboards du faux Anthropic : le premier déborde (un détail insécable trop long), le second tient.
const DEBORDE = { scenes: [
  { type: "points", duree: 5, points: [{ titre: "Un atelier", detail: LONG }] },
  { type: "fin", duree: 4, marque: "Atelier Dubois", phrase: "Réparer plutôt que jeter.", cta: "Passez nous voir" },
] };
const PROPRE = { scenes: [
  { type: "points", duree: 5, points: [{ titre: "Un atelier", detail: "Meubles et vélos, à Tours." }] },
  { type: "fin", duree: 4, marque: "Atelier Dubois", phrase: "Réparer plutôt que jeter.", cta: "Passez nous voir" },
] };
let vite: ReturnType<typeof servirStudioWeb>;
let anthropic: ReturnType<typeof Bun.serve>;
let navigateur: Browser;
const prompts: string[] = [];
const promptDe = (corps: { messages: { content: { type: string; text?: string }[] }[] }) => corps.messages[0].content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

beforeAll(async () => {
  process.env.MS_ESSAIS = "1";
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  anthropic = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_ANTHROPIC });
    const corps = await req.json();
    const prompt = promptDe(corps);
    prompts.push(prompt);
    const m = messageFactice(corps.model, prompt);
    if (prompt.includes("Schéma JSON d'une scène")) m.content[0].text = JSON.stringify(/mise en page : /.test(prompt) ? PROPRE : DEBORDE);
    if (prompt.startsWith("Tu choisis la charte graphique")) m.content[0].text = JSON.stringify({ ...CHARTE_FACTICE, police: "Cormorant Garamond" });
    return Response.json(m, { headers: CORS_ANTHROPIC });
  } });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
}, 180_000);

const borne = (p: Promise<unknown> | undefined, ms: number) => Promise.race([p, Bun.sleep(ms)]);
afterAll(async () => {
  delete process.env.MS_ESSAIS;
  vite?.kill();
  anthropic?.stop(true);
  await borne(navigateur?.close(), 15_000);
  if (!process.env.MS_GARDER) rmSync(dossier, { recursive: true, force: true });
}, 30_000);

describe("studio web : contrôle de mise en page dans le cadre isolé", () => {
  test("storyboard qui déborde refusé puis corrigé ; défaut montré par « Contrôler » ; avertissement au rendu", async () => {
    const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
    // Google Fonts sans réseau : la feuille et le fichier latin servis par le test ; tout le reste de Google refusé.
    const lues: string[] = [];
    await contexte.route("https://fonts.googleapis.com/**", (r) => { lues.push(r.request().url()); return r.fulfill({ body: CSS_GOOGLE, headers: { "content-type": "text/css", "access-control-allow-origin": "*" } }); });
    await contexte.route("https://fonts.gstatic.com/**", (r) => { lues.push(r.request().url()); return r.fulfill({ body: POLICE, headers: { "content-type": "font/woff2", "access-control-allow-origin": "*" } }); });
    const page = await contexte.newPage();
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    await page.goto(STUDIO);
    await page.waitForSelector(".accueil, .barre-accueil", { timeout: 30_000 });
    await page.evaluate((u) => localStorage.setItem("ms-anthropic-url", u), `http://127.0.0.1:${anthropic.port}/v1/messages`);
    await page.goto(`${STUDIO}/#/reglages/claude`);
    await page.fill("input[type=password]", CLE);
    await page.click("button:has-text('Enregistrer la clé')");
    await attendreCleGardee(page);

    await page.goto(`${STUDIO}/#/nouveau`);
    await page.click("button:has-text('Un brief')");
    await page.fill("input[required]", "Atelier Dubois");
    await page.fill("textarea", "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi.");
    // 9:16 : le détail insécable sort de sa colonne (même cas que l'intégration du moteur, tests/lint.test.ts).
    await page.click("button[role=radio]:has-text('9:16')");
    await page.click("form.formulaire-nouveau button.principal.grand");
    await page.waitForURL((u) => /#\/[a-z0-9-]+$/.test(u.hash) && !u.hash.endsWith("/nouveau"), { timeout: 15_000 });
    const nom = page.url().split("#/")[1];
    await page.click("button:has-text('Écrire le storyboard avec Claude')", { timeout: 15_000 });
    await page.waitForSelector("text=Fini : storyboard.", { timeout: 180_000 });
    const detail = () => page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom);

    // (1) Deux storyboards demandés : le second porte le défaut mesuré par la sonde sur le premier.
    const storyboards = prompts.filter((p) => p.includes("Schéma JSON d'une scène"));
    if (storyboards.length !== 2) console.error("journal du storyboard :", (await detail()).journal);
    expect(storyboards.length).toBe(2);
    expect(storyboards[1]).toMatch(/mise en page : scène 1 : le texte « [^»]*Uneligneinsécable[^»]* » (sort du cadre|est coupé)/);
    let d = await detail();
    expect(d.journal.some((l: string) => /essai 1\/3 refusé : mise en page : scène 1/.test(l))).toBe(true);
    expect(d.storyboard.scenes[0].points[0].detail).toBe("Meubles et vélos, à Tours.");
    expect(d.lint).toMatchObject({ aJour: true, messages: [] });
    await page.waitForSelector("text=Mise en page vérifiée", { timeout: 10_000 });

    // (3) Police de la charte : lue chez Google Fonts par la page, rangée dans le projet, portée par le film, chargée
    // par l'aperçu du studio.
    expect([...new Set(lues.map((u) => new URL(u).host))]).toEqual(["fonts.googleapis.com", "fonts.gstatic.com"]);
    expect(lues[0]).toContain("family=Cormorant%20Garamond");
    const etude = await page.evaluate(async (n) => (await fetch(`/media/${n}/etude.json`)).json(), nom);
    expect(etude.police).toEqual({ famille: "Cormorant Garamond", fichiers: [{ poids: "400 900", chemin: "polices/cormorant-garamond-400.woff2" }] });
    expect(etude.policeSource).toBe("google");
    expect(d.storyboard.da.police.famille).toBe("Cormorant Garamond");
    expect(await page.evaluate(async (n) => (await fetch(`/media/${n}/polices/cormorant-garamond-400.woff2`)).arrayBuffer().then((b) => b.byteLength), nom)).toBe(POLICE.length);
    await page.waitForFunction(() => [...document.fonts].some((f) => f.family.includes("Cormorant Garamond") && f.status === "loaded"), undefined, { timeout: 15_000 });

    // (2) Storyboard qui déborde, enregistré à la main : « Contrôler » relève le défaut, montré sur la scène.
    const sb = { ...d.storyboard, scenes: [{ ...d.storyboard.scenes[0], points: [{ titre: "Un atelier", detail: LONG }] }, d.storyboard.scenes[1]] };
    const put = await page.evaluate(async ([n, f]) => (await fetch(`/api/films/${n}/storyboard`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(f) })).status, [nom, sb] as const);
    expect(put).toBe(200);
    await page.reload();
    await page.waitForSelector("text=Mise en page non contrôlée", { timeout: 15_000 });
    await page.click("button:has-text('Mise en page non contrôlée')");
    await page.waitForSelector("text=/Mise en page : \\d+ défaut/", { timeout: 120_000 });
    d = await detail();
    expect(d.lint.aJour).toBe(true);
    expect(d.lint.messages.length).toBeGreaterThan(0);
    expect(d.lint.messages[0]).toMatch(/^scène 1 : /);
    await page.locator("button.bloc-corps").first().click();
    await page.waitForSelector(".alerte-lint", { timeout: 10_000 });

    // Rendu dans la page : le film sort, le défaut est un avertissement dans rendu.json.
    await page.click(".actions-studio button.principal");
    await page.click("button:has-text('Rendre le MP4')");
    let rendu: { miseEnPage?: string[] } | null = null;
    for (const fin = Date.now() + 180_000; !rendu && Date.now() < fin; await Bun.sleep(1000)) {
      rendu = await page.evaluate(async (n) => { const r = await fetch(`/media/${n}/rendu.json`); return r.ok ? r.json() : null; }, nom);
    }
    expect(rendu?.miseEnPage?.length).toBeGreaterThan(0);
    expect(rendu!.miseEnPage![0]).toMatch(/^scène 1 : le texte « [^»]*Uneligneinsécable/);

    // Police vue à l'image : la fin (« Réparer plutôt que jeter. ») en Cormorant Garamond, puis le même film en Figtree.
    const image = async (fichier: string) => {
      const b64 = await page.evaluate(async (n) => {
        const o = new Uint8Array(await (await fetch(`/media/${n}/film.mp4`)).arrayBuffer());
        let t = ""; for (let i = 0; i < o.length; i += 0x8000) t += String.fromCharCode(...o.subarray(i, i + 0x8000));
        return btoa(t);
      }, nom);
      const mp4 = join(dossier, `${fichier}.mp4`);
      await Bun.write(mp4, Buffer.from(b64, "base64"));
      const png = join(dossier, `${fichier}.png`);
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-ss", "7.5", "-i", mp4, "-frames:v", "1", png]);
      // MS_IMAGES=<dossier> : images gardées pour les regarder (le dossier temporaire de la série est supprimé).
      if (process.env.MS_IMAGES) Bun.spawnSync(["cp", png, join(process.env.MS_IMAGES, `${fichier}.png`)]);
      return png;
    };
    const avecCormorant = await image("cormorant");
    const sbFigtree = { ...sb, da: { ...sb.da, police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] } } };
    expect(await page.evaluate(async ([n, f]) => (await fetch(`/api/films/${n}/storyboard`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(f) })).status, [nom, sbFigtree] as const)).toBe(200);
    await page.reload();
    await page.waitForSelector(".actions-studio button.principal", { timeout: 15_000 });
    await page.click(".actions-studio button.principal");
    await page.click("button:has-text('Rendre le MP4')");
    let versions = 0;
    for (const fin = Date.now() + 180_000; versions < 2 && Date.now() < fin; await Bun.sleep(1000)) versions = (await detail()).versions.length;
    expect(versions).toBe(2);
    const avecFigtree = await image("figtree");
    // Écart entre les deux images : seul le dessin des lettres change (PSNR bas = images différentes).
    const psnr = Number(/average:([\d.]+|inf)/.exec(Bun.spawnSync(["ffmpeg", "-v", "info", "-i", avecCormorant, "-i", avecFigtree, "-lavfi", "psnr", "-f", "null", "-"]).stderr.toString())?.[1] ?? "inf");
    console.log(`police à l'image : PSNR Cormorant / Figtree = ${psnr} dB (images gardées avec MS_IMAGES=<dossier>)`);
    expect(psnr).toBeLessThan(40);
    expect(erreurs).toEqual([]);
  }, 500_000);
});
