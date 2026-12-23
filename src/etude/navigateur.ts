// Chrome piloté par Playwright (étude d'un site, visite filmée). MS_CHROME s'il est posé ; sinon celui de Playwright s'il est
// installé ; sinon celui du rendu, téléchargé au besoin : une machine neuve n'a pas à installer les navigateurs de Playwright.
import { chromium, type Browser } from "playwright";
import { optionsChromium } from "../chemins";
import { chromeUtilisable, preparerChromeDuRendu } from "../rendu/chrome-sonde";

const ABSENT = /Executable doesn't exist/i;

export async function lancerChromium(deps: { lancer?: typeof chromium.launch; preparer?: () => Promise<void>; chemin?: () => Promise<string | null> } = {}): Promise<Browser> {
  const lancer = deps.lancer ?? ((o) => chromium.launch(o));
  const preparer = deps.preparer ?? preparerChromeDuRendu;
  const chemin = deps.chemin ?? chromeUtilisable;
  // Chrome posé par l'app : essayé d'abord, comme pour un rendu.
  if (process.env.MS_CHROME && process.env.MS_CHROME_AUTO === "1") await preparer();
  if (process.env.MS_CHROME) return lancer({ ...optionsChromium(), executablePath: (await chemin()) ?? process.env.MS_CHROME });
  try { return await lancer({}); } catch (e) {
    if (!ABSENT.test(String((e as Error)?.message ?? e))) throw e;
    console.log("  navigateur de Playwright absent : l'étude prend le Chrome du rendu (téléchargé une seule fois, environ 140 Mo)");
    await preparer();
    const c = await chemin();
    if (!c) throw e;
    return lancer({ executablePath: c });
  }
}
