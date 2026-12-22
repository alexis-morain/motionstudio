// Captures de la page à 1440, 1024 et 390 px, plus un contrôle d'accessibilité et de poids.
// Usage (depuis site/ : `bun run build`, puis aperçu `../service/node_modules/.bin/wrangler dev --port 8790`) :
//   bun site/scripts/captures.ts [http://127.0.0.1:8790]
// Sorties : site/captures/<langue>-<largeur>.png (page entière) et -haut.png (premier écran), rapport.json.
import { chromium, type Page } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.argv[2] ?? "http://127.0.0.1:8790";
const sortie = join(import.meta.dir, "../captures");
mkdirSync(sortie, { recursive: true });

const largeurs = [
  { l: 1440, h: 900 },
  { l: 1024, h: 768 },
  { l: 390, h: 844 },
];
const pages = [
  { nom: "fr", chemin: "/" },
  { nom: "en", chemin: "/en/" },
];

// Contraste WCAG entre la couleur du texte et le premier fond opaque trouvé en remontant.
async function controler(page: Page) {
  return page.evaluate(() => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const fond = (el: Element | null): number[] => {
      while (el) {
        const c = rgb(getComputedStyle(el).backgroundColor);
        if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c;
        el = el.parentElement;
      }
      return [244, 244, 242];
    };
    const faibles: { texte: string; ratio: number; taille: string }[] = [];
    const vus = new Set<Element>();
    const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (marcheur.nextNode()) {
      const n = marcheur.currentNode;
      const el = n.parentElement;
      if (!el || vus.has(el) || !n.textContent?.trim()) continue;
      vus.add(el);
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || s.display === "none" || el.closest("[aria-hidden='true'], .piege, .sr, .saut")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const a = lum(rgb(s.color)), b = lum(fond(el));
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const grand = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
      if (ratio < (grand ? 3 : 4.5)) faibles.push({ texte: n.textContent.trim().slice(0, 60), ratio: Math.round(ratio * 100) / 100, taille: s.fontSize });
    }
    const titres = [...document.querySelectorAll("h1, h2, h3, h4")].map((h) => Number(h.tagName[1]));
    const sauts = titres.filter((n, i) => i > 0 && n > titres[i - 1] + 1).length;
    const sansAlt = [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).map((i) => i.getAttribute("src"));
    const videosSansNom = [...document.querySelectorAll("video")].filter((v) => !v.getAttribute("aria-label")).length;
    const debord = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const petits = [...document.querySelectorAll("body *")].filter((e) => {
      const s = getComputedStyle(e);
      return e.childNodes.length && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()) && parseFloat(s.fontSize) < 12 && !e.closest("[aria-hidden='true'], .piege");
    }).length;
    const boutonsSansNom = [...document.querySelectorAll("button, a")].filter((b) => !(b.getAttribute("aria-label") || b.textContent?.trim())).length;
    return { h1: document.querySelectorAll("h1").length, titres, sauts, sansAlt, videosSansNom, debord, petits, boutonsSansNom, faibles };
  });
}

const navigateur = await chromium.launch();
const rapport: Record<string, unknown> = {};
for (const p of pages) {
  for (const { l, h } of largeurs) {
    const ctx = await navigateur.newContext({ viewport: { width: l, height: h }, deviceScaleFactor: 1, reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    let octets = 0;
    page.on("response", async (r) => {
      const t = Number(r.headers()["content-length"] ?? 0);
      octets += t || (await r.body().catch(() => Buffer.alloc(0))).length;
    });
    await page.goto(base + p.chemin, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);
    const premier = octets;
    // Film du haut de page arrêté sur une image nette (scène « Site ») pour la capture.
    await page.evaluate(() => new Promise<void>((ok) => {
      const v = document.querySelector("[data-film]") as HTMLVideoElement;
      v.pause();
      v.addEventListener("seeked", () => ok(), { once: true });
      v.currentTime = 11;
      setTimeout(ok, 4000);
    }));
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(sortie, `${p.nom}-${l}-haut.png`) });
    // Défilement lent pour déclencher les entrées et les états, puis capture de la page entière.
    const hauteur = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < hauteur; y += Math.round(h * 0.6)) {
      await page.evaluate((y) => window.scrollTo(0, y), y);
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => document.querySelectorAll(".entre").forEach((e) => e.classList.add("vu")));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(sortie, `${p.nom}-${l}.png`), fullPage: true });
    rapport[`${p.nom}-${l}`] = { premierChargementKo: Math.round(premier / 1024), apresDefilementKo: Math.round(octets / 1024), ...(await controler(page)) };
    await ctx.close();
  }
}
// Le film en 9:16, sur la scène « Mobile » : le cadre doit montrer la vidéo entière.
for (const [l, h] of [[1440, 900], [390, 844]]) {
  const page = await navigateur.newPage({ viewport: { width: l, height: h } });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.click('[data-version="9x16"]');
  await page.waitForTimeout(2500);
  await page.click('[data-scene="5"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(sortie, `fr-${l}-9x16.png`) });
  await page.close();
}
// Même page sous « réduire les animations » : rien ne bouge, rien ne manque.
{
  const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  rapport.reduit = await page.evaluate(() => ({
    filmEnLecture: !(document.querySelector("[data-film]") as HTMLVideoElement).paused,
    cachees: [...document.querySelectorAll(".entre")].filter((e) => getComputedStyle(e).opacity !== "1").length,
  }));
  await page.screenshot({ path: join(sortie, "fr-1440-reduit.png") });
  await ctx.close();
}
await navigateur.close();
writeFileSync(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(JSON.stringify(rapport, null, 2));
