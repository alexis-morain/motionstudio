// Studio web (lot F3) de bout en bout dans Chrome : choisir un fournisseur local (LM Studio), saisir son adresse et ses
// modèles, charger la liste, tester la connexion, puis écrire le storyboard d'un petit film jusqu'au bout contre un faux
// serveur compatible OpenAI sur la boucle locale (port 1234). Vérifie aussi que l'ancienne clé Anthropic reste lisible
// et que le fournisseur « compatible » est renvoyé vers l'app. Captures dans MS_CAPTURES=<dossier> si donné.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { construireStudioWeb, servirStudioWeb } from "../scripts/studio-web";
import { messageFactice } from "../service/scripts/reponses-films";
import { attendreCleGardee } from "./aides/cle-fausse";

const PORT = (() => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; })();
const STUDIO = `http://127.0.0.1:${PORT}`;
const PORT_FAUX = 1234;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, authorization", "access-control-max-age": "600" };
let vite: ReturnType<typeof servirStudioWeb>;
let faux: ReturnType<typeof Bun.serve>;
let navigateur: Browser;
const appels: { chemin: string; modele?: string; prompt: string }[] = [];
const MODELE = "modele-local-a";

const texteDe = (c: unknown) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p: { type: string }) => p.type === "text").map((p: { text: string }) => p.text).join("\n") : "");

beforeAll(async () => {
  construireStudioWeb({ siBesoin: true });
  vite = servirStudioWeb(PORT);
  faux = Bun.serve({ hostname: "127.0.0.1", port: PORT_FAUX, async fetch(req) {
    const chemin = new URL(req.url).pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (chemin === "/v1/models") { appels.push({ chemin, prompt: "" }); return Response.json({ data: [{ id: MODELE }, { id: "modele-local-b" }] }, { headers: CORS }); }
    if (req.method !== "POST") { appels.push({ chemin: `${req.method} ${chemin}`, prompt: "" }); return new Response("introuvable", { status: 404, headers: CORS }); }
    const corps = await req.json() as { model: string; messages: { content: unknown }[] };
    const prompt = corps.messages.map((m) => texteDe(m.content)).join("\n");
    appels.push({ chemin, modele: corps.model, prompt });
    const texte = (messageFactice(corps.model, prompt).content[0] as { text: string }).text;
    return Response.json({ id: "x", model: corps.model, choices: [{ index: 0, message: { role: "assistant", content: texte }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 30 } }, { headers: CORS });
  } });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(STUDIO)).ok) break; } catch { /* vite démarre */ } await Bun.sleep(200); }
  navigateur = await chromium.launch({ channel: "chrome" });
}, 180_000);
afterAll(async () => { vite?.kill(); faux?.stop(true); await Promise.race([navigateur?.close(), Bun.sleep(15_000)]); }, 30_000);

describe("studio web : fournisseurs", () => {
  test("réglages, test de connexion, puis storyboard d'un petit film par un fournisseur local", async () => {
    const captures = process.env.MS_CAPTURES;
    if (captures) mkdirSync(captures, { recursive: true });
    const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 1000 }, locale: "fr-FR" });
    await contexte.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
    const page = await contexte.newPage();
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    const sortants: string[] = [];
    page.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== STUDIO && !/^(data|blob):/.test(r.url())) sortants.push(r.url()); });
    await page.goto(`${STUDIO}/#/reglages/claude`);
    await page.waitForSelector("select");

    // Les fournisseurs proposés : ceux d'une page ; pas « compatible » ni ChatGPT, renvoyés vers l'app.
    const options = await page.locator("select option").allInnerTexts();
    expect(options.some((o) => /LM Studio/.test(o))).toBe(true);
    expect(options.some((o) => /compatible/i.test(o))).toBe(false);
    expect(await page.locator(".reglages-claude").innerText()).toContain("app de bureau");

    // Une clé Anthropic d'avant : saisie, puis encore là après le changement de fournisseur et le retour.
    await page.fill("input[type=password]", "sk-ant-api03-" + "w".repeat(95));
    await page.click("button:has-text('Enregistrer la clé')");
    await attendreCleGardee(page);
    if (captures) await page.screenshot({ path: `${captures}/studio-web-anthropic.png` });

    await page.selectOption("select", "lmstudio");
    await page.waitForSelector("input[type=url]");
    expect(await page.locator("input[type=password]").count()).toBe(0); // local : pas de clé
    await page.fill("input[type=url]", `http://127.0.0.1:${PORT_FAUX}/v1`);
    await page.locator("input[type=url]").blur();
    await page.click("button:has-text('Charger la liste des modèles')");
    await page.waitForSelector("text=Liste des modèles chargée.");
    expect(await page.locator("datalist option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).toEqual([MODELE, "modele-local-b"]);
    await page.fill("input[list=modeles-fournisseur] >> nth=0", MODELE);
    await page.locator("input[list=modeles-fournisseur] >> nth=0").blur();
    await page.click("button:has-text('Tester la connexion')");
    await page.waitForSelector("text=/Ça marche : LM Studio/", { timeout: 15_000 });
    expect(await page.locator(".resultat-test").innerText()).toContain(`modèle ${MODELE}`);
    if (captures) await page.screenshot({ path: `${captures}/studio-web-lmstudio.png` });

    // Le réglage survit au rechargement ; Anthropic garde sa clé.
    await page.reload();
    await page.waitForSelector("select");
    expect(await page.locator("select").inputValue()).toBe("lmstudio");
    await page.selectOption("select", "anthropic");
    await page.waitForSelector("text=Clé gardée dans ce navigateur");
    await page.selectOption("select", "lmstudio");

    // Film sans site : storyboard entier par le fournisseur local.
    await page.goto(`${STUDIO}/#/nouveau`);
    await page.click("button:has-text('Un brief')");
    // Un fournisseur local avec son modèle est utilisable : pas de bandeau « aucun modèle utilisable ».
    await page.waitForSelector("form.formulaire-nouveau");
    await page.waitForTimeout(800);
    expect(await page.locator(".bandeau-sans-claude").count()).toBe(0);
    await page.fill("input[required]", "Atelier Local");
    await page.fill("textarea", "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi.");
    await page.click("form.formulaire-nouveau button.principal.grand");
    await page.waitForURL((u) => /#\/[a-z0-9-]+$/.test(u.hash) && !u.hash.endsWith("/nouveau"), { timeout: 15_000 });
    const nom = page.url().split("#/")[1];
    await page.waitForSelector("button:has-text('Écrire le storyboard')", { timeout: 15_000 });
    await page.click("button:has-text('Écrire le storyboard')");
    await page.waitForSelector("text=Fini : storyboard.", { timeout: 60_000 }).catch(async (e) => {
      console.error("storyboard non fini :", await page.locator(".bandeau").allInnerTexts(), JSON.stringify(await page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom)).slice(0, 1200), JSON.stringify(appels.map((a) => [a.chemin, a.modele])));
      throw e;
    });
    const d = await page.evaluate(async (n) => (await fetch(`/api/films/${n}`)).json(), nom);
    expect(d.storyboard.scenes.length).toBeGreaterThanOrEqual(3);
    expect(d.travail).toBeNull();
    const chat = appels.filter((a) => a.chemin.endsWith("/chat/completions"));
    expect(chat.length).toBeGreaterThanOrEqual(2);
    expect(chat.every((a) => a.modele === MODELE)).toBe(true);
    expect(chat[0].prompt).toStartWith("Réponds par le seul mot"); // le test de connexion
    expect(chat.slice(1).map((a) => a.prompt.slice(0, 30))).toContain("Tu choisis la charte graphique");
    const couts = await page.evaluate(async (n) => (await (await fetch(`/media/${n}/couts.json`)).json()).postes as { fournisseur: string }[], nom);
    expect(couts.every((c) => /LM Studio/.test(c.fournisseur))).toBe(true);
    if (captures) { await page.screenshot({ path: `${captures}/studio-web-film.png` }); }
    // Rien n'est parti ailleurs que vers le studio et le faux serveur local.
    // (le cadre de rendu du studio et la police de la charte, coupée par la route, ne sont pas des appels de modèle)
    expect(sortants.filter((u) => !u.startsWith(`http://127.0.0.1:${PORT_FAUX}/`) && !/fonts\.googleapis|\/rendu\//.test(u))).toEqual([]);
    expect(sortants.some((u) => /anthropic|openai|openrouter/.test(u))).toBe(false);
    expect(erreurs).toEqual([]);
  }, 300_000);
});
