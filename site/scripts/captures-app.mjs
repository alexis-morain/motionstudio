// Captures des nouveautés pour la page publique : la vraie app installée, de vrais clics, le vrai modèle, données à part.
//   node site/scripts/captures-app.mjs <film français> <film anglais> <sortie>   (MS_APP_EXE pour une autre app)
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
const [fr, en, sortie] = process.argv.slice(2);
mkdirSync(sortie, { recursive: true });
const DONNEES = mkdtempSync(join(tmpdir(), "ms-captures-"));
const garder = (f) => !/\/(rendus|exports|pack)(\/|$)|\/(film\.mp4|rendu\.json|directions\.json|variantes\.json|travail\.log|couts\.json)$/.test(f);
for (const [s, n] of [[fr, "saas-radar"], [en, "saas-radar-en"]]) cpSync(s, join(DONNEES, "films", n), { recursive: true, filter: garder });
for (const base of ["node_modules/.remotion/chrome-headless-shell", ".remotion/chrome-headless-shell"]) if (existsSync(base))
  for (const f of readdirSync(base, { recursive: true })) if (f.endsWith("/chrome-headless-shell") && statSync(join(base, f)).isFile()) writeFileSync(join(DONNEES, "chrome.txt"), resolve(base, f));
mkdirSync(join(DONNEES, "moteur"), { recursive: true });
{ // Le film anglais vient d'un site français. Une source anglaise, comme pour un site anglais : l'app écrit dans la langue de la source.
  const f = join(DONNEES, "films/saas-radar-en/etude.json"), e = JSON.parse(readFileSync(f, "utf8"));
  e.titre = "SaaS Radar, launch film"; e.langue = "en";
  e.description = "Editorial SaaS directory: compare the best software for entrepreneurs and freelancers. Independent reviews, public methodology, sponsoring disclosed.";
  e.texteSource = `SaaS Radar. Directory of the best SaaS tools for entrepreneurs and freelancers. ${e.description} Search for a tool, browse all categories, read the blog.`; writeFileSync(f, JSON.stringify(e));
}
const port = await new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const app = spawn(process.env.MS_APP_EXE ?? "/Applications/MotionStudio.app/Contents/MacOS/MotionStudio", [`--remote-debugging-port=${port}`], { env: { ...process.env, MS_DONNEES_APP: DONNEES }, stdio: "ignore" });
let nav, page;
const fini = async (n) => {
  await page.waitForTimeout(1500);
  for (const fin = Date.now() + 400_000; Date.now() < fin; await new Promise((r) => setTimeout(r, 1000))) {
    const d = await page.evaluate(async (x) => (await fetch(`/api/films/${x}`, { headers: { "x-ms-jeton": document.querySelector('meta[name="ms-jeton"]').content } })).json(), n);
    if (!d.travail && d.dernierTravail) { if (!(d.dernierTravail.ok ?? d.dernierTravail.reussi)) throw new Error(JSON.stringify(d.dernierTravail)); return d; }
  }
  throw new Error("travail non fini");
};
const textes = {
  fr: { film: "saas-radar", modele: "Lancement SaaS Radar", article: "L'atelier Vasseur ouvre ses portes le 14 mars.\n\nCette année, l'atelier a restauré 47 fauteuils, du Voltaire au club des années 1930. Le samedi 14 mars, de 10 h à 18 h, chacun pourra voir un siège mis à nu, choisir un tissu et repartir avec un devis." },
  en: { film: "saas-radar-en", modele: "SaaS Radar launch", article: "The Vasseur workshop opens its doors on March 14.\n\nThis year the workshop restored 47 armchairs, from Voltaire chairs to 1930s club chairs. On Saturday March 14, from 10 am to 6 pm, visitors can see a seat stripped to its frame, pick a fabric and leave with a quote." },
};
try {
  for (const fin = Date.now() + 120_000; !page; await new Promise((r) => setTimeout(r, 500))) {
    if (Date.now() > fin) throw new Error("fenêtre du studio absente");
    try { nav ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`); page = nav.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("http://127.0.0.1:")); } catch {}
  }
  const cdp = await page.context().newCDPSession(page);
  const taille = async (height) => { await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height, deviceScaleFactor: 2, mobile: false }); await page.waitForTimeout(800); };
  for (const l of ["fr", "en"]) {
    const t = textes[l];
    // Un bloc de l'inspecteur : fenêtre haute, 16 px de marge autour, pour ne couper aucun cadre.
    const prendre = async (nom, cible, dernier) => {
      await taille(cible ? 1500 : 800);
      let clip;
      if (cible) {
        await cible.scrollIntoViewIfNeeded(); await page.waitForTimeout(2500);
        const b = await cible.boundingBox(), fin = dernier ? await dernier.boundingBox() : b;
        clip = { x: b.x - 16, y: b.y + (nom === "pack" ? -12 : 4), width: b.width + 32, height: fin.y + fin.height - b.y + 12 };
      }
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
      writeFileSync(join(sortie, `${nom}-${l}.png`), Buffer.from(data, "base64")); console.log(nom, l);
    };
    await page.evaluate((x) => { localStorage.setItem("ms-langue", x); localStorage.setItem("ms-tuto", "vu"); localStorage.setItem("ms-visite", JSON.stringify({ etape: "creer", fini: true })); }, l);
    await page.evaluate((x) => { location.hash = `#/${x}`; }, t.film);
    await page.reload();
    await page.waitForSelector(".inspecteur [role=tab]"); await page.waitForTimeout(2500);
    await page.locator(".inspecteur [role=tab]").nth(1).click();
    const dir = page.locator(".directions");
    await dir.locator(".rangee button").click();
    await fini(t.film);
    await dir.locator("li button").nth(3).waitFor({ timeout: 20_000 });
    await prendre("directions", dir, dir.locator("ul"));
    await dir.locator("li button").nth(1).click(); await page.waitForTimeout(4000);
    await taille(800); await dir.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
    await prendre("directions-page");
    await dir.locator("li button").nth(0).click(); await page.waitForTimeout(3000);
    const accroche = JSON.parse(readFileSync(join(DONNEES, "films", t.film, "storyboard.json"), "utf8")).scenes.findIndex((s) => s.type === "accroche");
    await page.locator(".bloc-corps").nth(accroche).click();
    const acc = page.locator(".accroches:not(.directions)");
    await acc.locator(".rangee button").click();
    await fini(t.film);
    await acc.locator("li button").nth(3).waitFor({ timeout: 20_000 });
    await prendre("accroches", acc);
    await page.getByRole("tab", { name: /^Export/ }).click();
    await page.getByRole("button", { name: /Rendre le MP4|Render MP4/ }).click();
    await fini(t.film);
    await page.locator(".pack button").first().click();
    await fini(t.film);
    await page.waitForTimeout(3000);
    await prendre("pack", page.locator(".pack"), page.locator(".pack textarea"));
    cpSync(join(DONNEES, "films", t.film, "pack"), join(sortie, `pack-${l}`), { recursive: true });
    const g = page.locator(".garder-modele");
    await g.locator("summary").click(); await g.locator("input").fill(t.modele); await g.getByRole("button").click();
    await page.waitForTimeout(1200);
    await page.evaluate(() => { location.hash = "#/nouveau"; });
    await page.locator(".modeles button", { hasText: t.modele }).waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: /^(Un article ou un PDF|An article or a PDF)/ }).click();
    await page.locator(".article-source textarea").fill(t.article);
    await page.waitForTimeout(1000);
    await prendre("depart");
  }
} catch (e) { console.log("ÉCHEC", e.message); await page?.screenshot({ path: join(sortie, "echec.png") }); process.exitCode = 1; }
finally { await nav?.close().catch(() => {}); app.kill(); console.log("données :", DONNEES); }
