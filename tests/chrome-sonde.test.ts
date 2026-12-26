// Garde-fou du Chrome de rendu (23/12, après le Chrome 158 de Remotion bloqué sur le Mac d'Alexis) : essai de 5 s
// sur une page minimale, bascule vers le chrome-headless-shell de Playwright, message clair sinon. Les faux Chrome
// sont des scripts shell : l'un répond comme --dump-dom, l'autre bloque en ignorant SIGTERM et laisse un enfant.
import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chercherShellPlaywright, choisirChromeDuRendu, dossiersPlaywright, ErreurChrome, retenirChrome, chromeRetenu, sonderChrome } from "../src/rendu/chrome-sonde";

const DOSSIER = mkdtempSync(join(tmpdir(), "ms-chrome-sonde-"));
afterAll(() => rmSync(DOSSIER, { recursive: true, force: true }));

function faux(nom: string, corps: string): string {
  const f = join(DOSSIER, nom);
  writeFileSync(f, `#!/bin/sh\n${corps}\n`);
  chmodSync(f, 0o755);
  return f;
}
// Répond : la page de la sonde, telle que --dump-dom la sort après requestAnimationFrame.
const repond = faux("repond.sh", `echo '<html><head></head><body>ms-raf-ok</body></html>'`);
// Muet : la page ne tourne pas (rien après le chargement).
const muet = faux("muet.sh", `echo '<html><head></head><body></body></html>'`);
// Bloque : ignore SIGTERM, lance un « processus GPU » qui bloque aussi, et note son numéro.
const pidEnfant = join(DOSSIER, "enfant.pid");
const bloque = faux("bloque.sh", `trap '' TERM\nsh -c "trap '' TERM; sleep 600" &\necho $! > ${pidEnfant}\nsleep 600`);

const vivant = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

describe("sonderChrome", () => {
  test("un Chrome qui exécute la page répond", async () => {
    const r = await sonderChrome(repond, 5000);
    expect(r.ok).toBe(true);
  });

  test("un Chrome qui charge sans faire tourner requestAnimationFrame ne compte pas", async () => {
    const r = await sonderChrome(muet, 5000);
    expect(r.ok).toBe(false);
  });

  test("un Chrome qui bloque : échec au bout du délai, lui et ses enfants tués", async () => {
    const t = Date.now();
    const r = await sonderChrome(bloque, 800);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.raison).toContain("0,8 s");
    expect(Date.now() - t).toBeLessThan(3000);
    const pid = Number(readFileSync(pidEnfant, "utf8"));
    // Laisse au noyau le temps de ranger le processus tué.
    for (let i = 0; i < 20 && vivant(pid); i++) await Bun.sleep(50);
    expect(vivant(pid)).toBe(false);
  });

  test("un chemin absent : échec lisible, pas d'exception", async () => {
    const r = await sonderChrome(join(DOSSIER, "absent"), 1000);
    expect(r.ok).toBe(false);
  });
});

describe("Chrome de Playwright : où le chercher", () => {
  test("dossiers du cache selon la plateforme, PLAYWRIGHT_BROWSERS_PATH d'abord", () => {
    expect(dossiersPlaywright({}, "darwin", "/Users/a")).toEqual(["/Users/a/Library/Caches/ms-playwright"]);
    expect(dossiersPlaywright({}, "linux", "/home/a")).toEqual(["/home/a/.cache/ms-playwright"]);
    expect(dossiersPlaywright({ LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" }, "win32", "C:\\Users\\a")[0]).toContain("ms-playwright");
    expect(dossiersPlaywright({ PLAYWRIGHT_BROWSERS_PATH: "/opt/pw" }, "linux", "/home/a")[0]).toBe("/opt/pw");
  });

  test("le chrome-headless-shell le plus récent du cache, selon la plateforme", () => {
    const cache = join(DOSSIER, "cache");
    const poser = (rev: number, sous: string, nom: string) => {
      mkdirSync(join(cache, `chromium_headless_shell-${rev}`, sous), { recursive: true });
      writeFileSync(join(cache, `chromium_headless_shell-${rev}`, sous, nom), "");
    };
    poser(1200, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
    poser(1228, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
    poser(1228, "chrome-headless-shell-linux64", "chrome-headless-shell");
    poser(1228, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
    mkdirSync(join(cache, "chromium-1300"), { recursive: true }); // un Chromium complet ne compte pas
    const env = { PLAYWRIGHT_BROWSERS_PATH: cache };
    expect(chercherShellPlaywright(env, "darwin", "/x", "arm64")).toBe(join(cache, "chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell"));
    expect(chercherShellPlaywright(env, "linux", "/x", "x64")).toBe(join(cache, "chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell"));
    expect(chercherShellPlaywright(env, "win32", "/x", "x64")).toBe(join(cache, "chromium_headless_shell-1228/chrome-headless-shell-win64/chrome-headless-shell.exe"));
    expect(chercherShellPlaywright({ PLAYWRIGHT_BROWSERS_PATH: join(DOSSIER, "vide") }, "darwin", "/x", "arm64")).toBeNull();
  });
});

describe("choisirChromeDuRendu", () => {
  const sondes = (reponses: Record<string, boolean>) => {
    const appels: string[] = [];
    const sonder = async (c: string) => { appels.push(c); return reponses[c] ? { ok: true as const, ms: 10 } : { ok: false as const, raison: "pas de réponse en 5 s" }; };
    return { appels, sonder };
  };

  test("MS_CHROME posé : pris tel quel, sans essai", async () => {
    const s = sondes({});
    expect(await choisirChromeDuRendu({ msChrome: "/mon/chrome", chromeRemotion: "/r", sonder: s.sonder, playwright: () => "/pw" })).toEqual({ chemin: "/mon/chrome" });
    expect(s.appels).toEqual([]);
  });

  test("le Chrome de Remotion répond : rien ne change", async () => {
    const s = sondes({ "/r": true });
    expect(await choisirChromeDuRendu({ chromeRemotion: "/r", sonder: s.sonder, playwright: () => "/pw" })).toEqual({ chemin: null });
  });

  test("il bloque et Playwright en a un qui répond : bascule, une ligne au journal", async () => {
    const s = sondes({ "/pw": true });
    const r = await choisirChromeDuRendu({ chromeRemotion: "/r", sonder: s.sonder, playwright: () => "/pw" });
    expect(r.chemin).toBe("/pw");
    expect(r.note).toContain("/pw");
    expect(r.note).not.toContain("\n");
    expect(s.appels).toEqual(["/r", "/pw"]);
  });

  test("il bloque sans secours : erreur claire et définitive, avec la commande", async () => {
    const s = sondes({});
    const sans = choisirChromeDuRendu({ chromeRemotion: "/r", sonder: s.sonder, playwright: () => null });
    await expect(sans).rejects.toBeInstanceOf(ErreurChrome);
    await expect(sans).rejects.toThrow(/playwright install chromium-headless-shell/);
    await expect(choisirChromeDuRendu({ chromeRemotion: "/r", sonder: s.sonder, playwright: () => "/pw" })).rejects.toThrow(/MS_CHROME/);
  });

  test("déjà vu bloqué : on n'y revient pas, celui de Playwright est essayé tout de suite", async () => {
    const s = sondes({ "/r": true, "/pw": true });
    expect(await choisirChromeDuRendu({ chromeRemotion: "/r", dejaBloque: true, sonder: s.sonder, playwright: () => "/pw" })).toEqual({ chemin: "/pw", bloque: true });
    expect(s.appels).toEqual(["/pw"]);
  });

  test("déjà vu bloqué mais plus de secours : celui de Remotion est réessayé", async () => {
    const s = sondes({ "/r": true });
    expect(await choisirChromeDuRendu({ chromeRemotion: "/r", dejaBloque: true, sonder: s.sonder, playwright: () => "/pw" })).toEqual({ chemin: null });
    expect(await choisirChromeDuRendu({ chromeRemotion: "/r", dejaBloque: true, sonder: s.sonder, playwright: () => null })).toEqual({ chemin: null });
  });

  test("pas encore de Chrome de Remotion : rien à essayer, Remotion le télécharge", async () => {
    const s = sondes({});
    expect(await choisirChromeDuRendu({ chromeRemotion: null, sonder: s.sonder, playwright: () => "/pw" })).toEqual({ chemin: null });
    expect(s.appels).toEqual([]);
  });
});

// Audit du 25/12 : l'essai de 5 s n'est plus repayé à chaque travail. Le fichier ne garde que le Chrome bloqué, jamais
// un programme à lancer.
describe("Chrome bloqué gardé dans preferences.json", () => {
  const avec = async (f: (prefs: string, chrome: string) => void | Promise<void>) => {
    const prefs = join(DOSSIER, "preferences.json");
    const chrome = join(DOSSIER, "chrome-remotion");
    writeFileSync(chrome, "v1");
    writeFileSync(prefs, JSON.stringify({ langue: "fr" }));
    process.env.MS_PREFERENCES = prefs;
    try { await f(prefs, chrome); } finally { delete process.env.MS_PREFERENCES; }
  };
  const JOUR = 86_400_000;

  test("retenu, puis relu ; les autres préférences restent", () => avec((prefs, chrome) => {
    expect(chromeRetenu(chrome)).toBe(false);
    retenirChrome(chrome, true);
    expect(chromeRetenu(chrome)).toBe(true);
    expect(JSON.parse(readFileSync(prefs, "utf8")).langue).toBe("fr");
  }));
  test("oublié pour un autre Chrome, un Chrome mis à jour ou après une semaine", () => avec((_, chrome) => {
    retenirChrome(chrome, true);
    expect(chromeRetenu(join(DOSSIER, "autre"))).toBe(false);
    expect(chromeRetenu(chrome, Date.now() + 8 * JOUR)).toBe(false);
    writeFileSync(chrome, "version suivante");
    expect(chromeRetenu(chrome)).toBe(false);
  }));
  test("effacé quand il répond de nouveau ; rien d'écrit s'il n'y avait rien", () => avec((prefs, chrome) => {
    retenirChrome(chrome, true);
    retenirChrome(chrome, false);
    expect(JSON.parse(readFileSync(prefs, "utf8"))).toEqual({ langue: "fr" });
  }));
});
