// Galerie d'exemples (23/12), jouée dans Chrome sur le studio local : chaque exemple du catalogue a sa vidéo muette, non
// chargée d'avance, servie par plages ; « Créer un film comme celui-ci » ouvre Nouveau film avec le format, la durée et le
// brief guidé du gabarit. Environ 30 s (construction de l'interface comprise).
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { creerApi } from "../src/serveur/api";
import { construireUi } from "../scripts/serveur";
import { EXEMPLES } from "../src/exemples/catalogue";

const RACINE = join(import.meta.dir, "..");
const JETON = "jeton-de-la-galerie-exemples";
let serveur: ReturnType<typeof Bun.serve>;
let navigateur: Browser;
let base = "";

beforeAll(async () => {
  construireUi();
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: creerApi({ racine: mkdtempSync(join(tmpdir(), "ms-exemples-")), ui: join(RACINE, "ui/dist"), jeton: JETON, lancer: () => {} }) });
  base = `http://127.0.0.1:${serveur.port}`;
  navigateur = await chromium.launch();
}, 180_000);

afterAll(async () => {
  await navigateur?.close();
  await serveur?.stop(true);
});

test("le catalogue a six exemples, leurs médias légers et présents", () => {
  expect(EXEMPLES).toHaveLength(6);
  let poids = 0;
  for (const e of EXEMPLES) for (const f of ["apercu.mp4", "poster.jpg"]) {
    const p = join(RACINE, "ui/public/exemples", e.slug, f);
    expect(existsSync(p)).toBe(true);
    poids += statSync(p).size;
  }
  expect(poids).toBeLessThan(25e6);
});

test("vidéo servie par plages (Safari), depuis ui/dist", async () => {
  const r = await fetch(`${base}/exemples/${EXEMPLES[0].slug}/apercu.mp4`, { headers: { range: "bytes=0-99" } });
  expect(r.status).toBe(206);
  expect(r.headers.get("content-type")).toBe("video/mp4");
});

test("galerie : vidéos muettes sans préchargement, et « Créer un film comme celui-ci » pré-remplit Nouveau film", async () => {
  const page = await navigateur.newPage({ locale: "fr-FR", viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/#/exemples`);
  await page.getByRole("heading", { level: 1, name: "Exemples" }).waitFor();
  const videos = page.locator(".ex-video video");
  await expect(videos.count()).resolves.toBe(EXEMPLES.length);
  for (const v of await videos.all()) {
    expect(await v.evaluate((x: HTMLVideoElement) => [x.muted, x.preload, x.autoplay])).toEqual([true, "none", false]);
  }
  expect(await page.getByRole("link", { name: "Exemples" }).getAttribute("aria-current")).toBe("page");
  const social = EXEMPLES.findIndex((e) => e.gabarit.format === "9:16");
  await page.getByRole("link", { name: "Créer un film comme celui-ci" }).nth(social).click();
  await page.getByRole("heading", { level: 1, name: "Nouveau film" }).waitFor();
  await expect(page.locator(".formats [role=radio]", { hasText: "9:16" }).getAttribute("aria-checked")).resolves.toBe("true");
  await expect(page.locator(".segmente [role=radio]", { hasText: /^15 s$/ }).getAttribute("aria-checked")).resolves.toBe("true");
  await expect(page.locator(".brief-guide textarea").first().inputValue()).resolves.toBe(EXEMPLES[social].gabarit.briefGuide.histoire);
  await page.close();
}, 60_000);

test("en anglais, la galerie parle anglais", async () => {
  const page = await navigateur.newPage({ locale: "en-US" });
  await page.goto(`${base}/#/exemples`);
  await page.getByRole("heading", { level: 1, name: "Examples" }).waitFor();
  await expect(page.getByRole("link", { name: "Make a film like this one" }).count()).resolves.toBe(EXEMPLES.length);
  await page.close();
}, 60_000);
