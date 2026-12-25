// Spécification testable de la sécurité de la fenêtre Electron (lot 0.4, branchée au lot 0.3), sur de faux objets.
import { describe, expect, test } from "bun:test";
import {
  avantPret, brancherSecurite, COMMUTATEURS, LIEN_REGLAGES_APP, lienExterne, navigationAutorisee, origineStudio, PREFERENCES_FENETRE, requeteAutorisee,
} from "../app/securite";

const O = "http://127.0.0.1:4317";

describe("fenêtre de l'app", () => {
  test("sans Node, isolée, sans webview", () => {
    expect(PREFERENCES_FENETRE).toMatchObject({ contextIsolation: true, sandbox: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, webSecurity: true, webviewTag: false });
  });

  test("chaque iframe sandbox dans son processus (une scène qui boucle ne fige pas le studio)", () => {
    const poses: string[] = [];
    avantPret({ commandLine: { appendSwitch: (n, v) => { poses.push(v ? `${n}=${v}` : n); } } });
    expect(poses).toEqual(["site-per-process", "enable-features=IsolateSandboxedIframes"]);
    expect(COMMUTATEURS).toHaveLength(2);
  });

  test("origine du studio : locale seulement", () => {
    expect(origineStudio("http://127.0.0.1:4317/#/film")).toBe(O);
    expect(() => origineStudio("http://192.168.1.50:4317")).toThrow(/non locale/);
    expect(() => origineStudio("https://exfil.example")).toThrow(/non locale/);
  });
});

describe("requêtes et navigation", () => {
  test("seul le studio local (et les données en ligne) passe", () => {
    expect(requeteAutorisee(`${O}/api/films`, O)).toBe(true);
    expect(requeteAutorisee(`${O}/media/a/x.png`, O)).toBe(true);
    expect(requeteAutorisee("data:image/png;base64,AA", O)).toBe(true);
    for (const u of ["https://exfil.example/v", "http://127.0.0.1:9999/api", "http://localhost:4317/api/films", "file:///etc/passwd", "ws://127.0.0.1:4317", "pas une adresse"]) {
      expect(requeteAutorisee(u, O)).toBe(false);
    }
  });

  test("la page reste dans le studio ; un cadre ne charge que sa page", () => {
    expect(navigationAutorisee(`${O}/#/film`, O, true)).toBe(true);
    expect(navigationAutorisee(`${O}/bac-a-sable/`, O, true)).toBe(false);
    expect(navigationAutorisee("https://exfil.example/?d=1", O, true)).toBe(false);
    expect(navigationAutorisee(`${O}/bac-a-sable/`, O, false)).toBe(true);
    expect(navigationAutorisee(`${O}/api/films`, O, false)).toBe(false);
    expect(navigationAutorisee("https://exfil.example/nav", O, false)).toBe(false);
    expect(navigationAutorisee("data:text/html,x", O, false)).toBe(false);
  });

  test("liens externes : https depuis la page, dans le navigateur du système ; rien depuis un cadre", () => {
    expect(lienExterne("https://saasradar.fr", true)).toBe("https://saasradar.fr/");
    expect(lienExterne("http://saasradar.fr", true)).toBeNull();
    expect(lienExterne("https://exfil.example", false)).toBeNull();
  });
});

describe("branchement sur la fenêtre (faux Electron)", () => {
  function faux() {
    const ecouteurs: Record<string, (...a: never[]) => void> = {};
    const r: { avant?: (d: { url: string }, cb: (x: { cancel: boolean }) => void) => void; permission?: (wc: unknown, p: string, cb: (ok: boolean) => void) => void;
      verif?: () => boolean; ouverture?: (d: { url: string; referrer?: { url: string } }) => { action: string } } = {};
    const ouverts: string[] = [];
    const refus: string[] = [];
    const reglages: (number | string)[] = [];
    brancherSecurite(
      { on: (n, f) => { ecouteurs[n] = f; }, setWindowOpenHandler: (f) => { r.ouverture = f; } },
      { webRequest: { onBeforeRequest: (f) => { r.avant = f; } }, setPermissionRequestHandler: (f) => { r.permission = f; }, setPermissionCheckHandler: (f) => { r.verif = f; } },
      O, { openExternal: (u) => ouverts.push(u) }, (q) => refus.push(q), (panneau) => reglages.push(panneau ?? 1),
    );
    return { ecouteurs, r, ouverts, refus, reglages };
  }

  test("requête vers l'extérieur annulée et notée", () => {
    const { r, refus } = faux();
    const vu: boolean[] = [];
    r.avant!({ url: "https://exfil.example/vol" }, (x) => vu.push(x.cancel));
    r.avant!({ url: `${O}/api/films` }, (x) => vu.push(x.cancel));
    expect(vu).toEqual([true, false]);
    expect(refus).toEqual(["requête refusée : https://exfil.example/vol"]);
  });

  test("cadre qui navigue : empêché ; permissions refusées ; aucune fenêtre ouverte, lien https du studio vers le navigateur", () => {
    const { ecouteurs, r, ouverts } = faux();
    let empeche = 0;
    (ecouteurs["will-frame-navigate"] as (e: unknown) => void)({ url: "https://exfil.example/nav", isMainFrame: false, preventDefault: () => { empeche++; } });
    (ecouteurs["will-frame-navigate"] as (e: unknown) => void)({ url: `${O}/bac-a-sable/`, isMainFrame: false, preventDefault: () => { empeche++; } });
    (ecouteurs["will-navigate"] as (e: unknown, u: string) => void)({ preventDefault: () => { empeche++; } }, "https://exfil.example");
    (ecouteurs["will-attach-webview"] as (e: unknown) => void)({ preventDefault: () => { empeche++; } });
    expect(empeche).toBe(3);
    const permis: boolean[] = [];
    r.permission!({}, "media", (ok) => permis.push(ok));
    expect(permis).toEqual([false]);
    expect(r.verif!()).toBe(false);
    expect(r.ouverture!({ url: "https://saasradar.fr", referrer: { url: `${O}/` } })).toEqual({ action: "deny" });
    expect(r.ouverture!({ url: "https://exfil.example", referrer: { url: `${O}/bac-a-sable/` } })).toEqual({ action: "deny" });
    expect(ouverts).toEqual(["https://saasradar.fr/"]);
  });

  test("lien du studio vers les réglages de l'app : ouvre la fenêtre de réglages, jamais depuis un cadre de scène libre ni vers le navigateur", () => {
    const { r, ouverts, reglages } = faux();
    expect(r.ouverture!({ url: LIEN_REGLAGES_APP, referrer: { url: `${O}/` } })).toEqual({ action: "deny" });
    expect(reglages).toEqual([1]);
    expect(r.ouverture!({ url: LIEN_REGLAGES_APP, referrer: { url: `${O}/bac-a-sable/` } })).toEqual({ action: "deny" });
    expect(reglages).toEqual([1]);
    // Un panneau précis : seulement ceux de la liste.
    for (const fin of ["/elevenlabs", "/films", "/inconnu", "/films/../x"]) r.ouverture!({ url: `${LIEN_REGLAGES_APP}${fin}`, referrer: { url: `${O}/` } });
    r.ouverture!({ url: `${LIEN_REGLAGES_APP}/films`, referrer: { url: `${O}/bac-a-sable/` } });
    expect(reglages).toEqual([1, "elevenlabs", "films"]);
    expect(ouverts).toEqual([]);
  });
});
