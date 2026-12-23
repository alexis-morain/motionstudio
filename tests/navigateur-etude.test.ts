// Chrome de l'étude sur une machine neuve : celui de Playwright s'il est là, sinon celui du rendu. Lancement simulé.
import { afterEach, expect, test } from "bun:test";
import type { Browser } from "playwright";
import { lancerChromium } from "../src/etude/navigateur";

const avant = { c: process.env.MS_CHROME, a: process.env.MS_CHROME_AUTO };
const poser = (k: string, v?: string) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
afterEach(() => { poser("MS_CHROME", avant.c); poser("MS_CHROME_AUTO", avant.a); });

function faux(echecSansChemin?: string) {
  const vus: (string | undefined)[] = [];
  let prepare = 0;
  return { vus, prepare: () => prepare, deps: {
    lancer: (async (o?: { executablePath?: string }) => {
      vus.push(o?.executablePath);
      if (!o?.executablePath && echecSansChemin) throw new Error(echecSansChemin);
      return {} as Browser;
    }) as never,
    preparer: async () => { prepare++; }, chemin: async () => "/rendu/chrome",
  } };
}

test("Playwright a son navigateur : pris, rien n'est téléchargé", async () => {
  poser("MS_CHROME");
  const f = faux();
  await lancerChromium(f.deps);
  expect(f.vus).toEqual([undefined]);
  expect(f.prepare()).toBe(0);
});
test("navigateur de Playwright absent : le Chrome du rendu prend sa place", async () => {
  poser("MS_CHROME");
  const f = faux("browserType.launch: Executable doesn't exist at /x. npx playwright install");
  await lancerChromium(f.deps);
  expect(f.vus).toEqual([undefined, "/rendu/chrome"]);
  expect(f.prepare()).toBe(1);
});
test("une autre panne n'est pas masquée", async () => {
  poser("MS_CHROME");
  await expect(lancerChromium(faux("Target closed").deps)).rejects.toThrow("Target closed");
});
test("MS_CHROME de l'app : essayé d'abord ; de l'utilisateur : pris tel quel", async () => {
  poser("MS_CHROME", "/app/chrome"); poser("MS_CHROME_AUTO", "1");
  const app = faux();
  await lancerChromium(app.deps);
  expect(app.prepare()).toBe(1);
  poser("MS_CHROME_AUTO");
  const lui = faux();
  await lancerChromium(lui.deps);
  expect(lui.prepare()).toBe(0);
});
