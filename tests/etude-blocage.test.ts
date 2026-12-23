// Lot W5 : adresses étudiables, pages de protection anti-robot, erreurs traduites en messages clairs. Pur.
import { describe, expect, test } from "bun:test";
import { adresseEtudiable, ErreurEtude, expliquerErreur, protectionDe, verifierPageChargee, type ApercuPage } from "../src/etude/blocage";

const apercu = (a: Partial<ApercuPage>): ApercuPage => ({ titre: "", texte: "", longueur: 0, marques: [], ...a });
const code = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as ErreurEtude).code; } };

describe("adresses étudiables", () => {
  test("http et https publics passent", () => {
    expect(adresseEtudiable("https://saasradar.fr").hostname).toBe("saasradar.fr");
    expect(adresseEtudiable("  http://www.exemple.com/page?a=1 ").pathname).toBe("/page");
  });
  test("autres protocoles, réseau local, adresses internes et identifiants refusés", () => {
    for (const u of ["file:///etc/passwd", "ftp://exemple.fr", "javascript:alert(1)", "http://localhost:8787", "http://127.0.0.1/", "http://10.0.0.2",
      "http://192.168.1.50", "http://172.20.1.1", "http://169.254.169.254/latest", "http://100.64.10.20", "http://[::1]/", "http://[fd00::1]/",
      "http://intranet", "http://nas.local", "https://a:b@exemple.fr", "pas une adresse"]) {
      expect(code(() => adresseEtudiable(u))).toBe("adresse");
    }
  });
  test("point final et majuscules ne contournent pas la garde (retour du checker)", () => {
    for (const u of ["http://localhost./", "http://localhost.:8080/", "http://LOCALHOST/", "http://foo.localhost./", "http://metadata.google.internal./",
      "http://x.local./", "http://nas.LOCAL", "http://127.0.0.1./", "http://10.0.0.1../"]) {
      expect([u, code(() => adresseEtudiable(u))]).toEqual([u, "adresse"]);
    }
    expect(adresseEtudiable("https://Exemple.FR./").hostname).toBe("exemple.fr.");
  });
  test("plages réservées, multidiffusion, formes numériques, IPv6 en clair, noms qui encodent une IP privée", () => {
    for (const u of ["http://192.0.0.8/", "http://198.18.0.1/", "http://198.19.255.1/", "http://224.0.0.1/", "http://239.1.1.1/", "http://240.0.0.1/",
      "http://255.255.255.255/", "http://0.0.0.0/", "http://2130706433/", "http://0x7f.1/", "http://[::ffff:127.0.0.1]/", "http://[2001:db8::1]/",
      "http://10.0.0.1.nip.io/", "http://app.192.168.1.50.nip.io/", "http://10-0-0-1.sslip.io/", "http://169-254-169-254.sslip.io/", "http://7f000001.nip.io/"]) {
      expect([u, code(() => adresseEtudiable(u))]).toEqual([u, "adresse"]);
    }
    expect(adresseEtudiable("http://93.184.216.34/").hostname).toBe("93.184.216.34");
    expect(adresseEtudiable("https://8.8.8.8.nip.io/").hostname).toBe("8.8.8.8.nip.io");
  });
  test("ports : 80, 443, 8080 et 8443 seulement (sauf boucle locale permise)", () => {
    for (const p of ["", ":80", ":443", ":8080", ":8443"]) expect(adresseEtudiable(`https://exemple.fr${p}/`).hostname).toBe("exemple.fr");
    for (const p of [":22", ":25", ":6379", ":3000", ":9200"]) expect(code(() => adresseEtudiable(`https://exemple.fr${p}/`))).toBe("adresse");
    expect(adresseEtudiable("http://127.0.0.1:61234/", true).port).toBe("61234");
  });
  test("la boucle locale passe seulement si elle est permise (service local, tests)", () => {
    expect(adresseEtudiable("http://127.0.0.1:5000/", true).port).toBe("5000");
    expect(code(() => adresseEtudiable("http://192.168.1.50/", true))).toBe("adresse");
  });
});

describe("pages de protection", () => {
  test("Cloudflare, DataDome, captcha reconnus ; une page riche n'en est pas une", () => {
    expect(protectionDe(apercu({ titre: "Just a moment...", longueur: 120 }))).toBe("Cloudflare");
    expect(protectionDe(apercu({ titre: "Shop", marques: ["https://geo.captcha-delivery.com/captcha/ "], longueur: 50 }))).toBe("DataDome");
    expect(protectionDe(apercu({ texte: "Verify you are human by completing the action below.", longueur: 80 }))).toBe("captcha");
    expect(protectionDe(apercu({ titre: "Atelier", marques: ["https://www.google.com/recaptcha/api.js "], longueur: 5000 }))).toBeNull();
    expect(protectionDe(apercu({ titre: "Atelier Test", longueur: 300 }))).toBeNull();
  });
  test("erreur HTTP : 403 sans contenu = bloqué, 404 = http, 404 avec contenu = étudiée", () => {
    expect(code(() => verifierPageChargee(403, apercu({ longueur: 20 }), "x.fr"))).toBe("bloque");
    expect(code(() => verifierPageChargee(404, apercu({ longueur: 20 }), "x.fr"))).toBe("http");
    expect(code(() => verifierPageChargee(404, apercu({ longueur: 3000 }), "x.fr"))).toBeNull();
    expect(code(() => verifierPageChargee(200, apercu({ titre: "Just a moment...", longueur: 100 }), "x.fr"))).toBe("bloque");
    expect(code(() => verifierPageChargee(null, apercu({ longueur: 10 }), "x.fr"))).toBeNull();
  });
  test("le message dit quoi faire", () => {
    try { verifierPageChargee(200, apercu({ titre: "Just a moment...", longueur: 100 }), "exemple.fr"); } catch (e) {
      expect((e as Error).message).toContain("exemple.fr bloque les robots");
      expect((e as Error).message).toContain("Pars d'un brief");
    }
  });
});

describe("erreurs traduites", () => {
  test("Playwright et Browser Run → codes et messages", () => {
    expect(expliquerErreur(new Error("page.goto: net::ERR_NAME_NOT_RESOLVED at https://zzz.invalid/"), "zzz.invalid").code).toBe("introuvable");
    expect(expliquerErreur(new Error("page.goto: Timeout 45000ms exceeded."), "x.fr").code).toBe("lent");
    expect(expliquerErreur(new Error("net::ERR_CONNECTION_REFUSED"), "x.fr").code).toBe("injoignable");
    expect(expliquerErreur(new Error("net::ERR_CERT_AUTHORITY_INVALID"), "x.fr").code).toBe("injoignable");
    expect(expliquerErreur(new Error("Unable to create new browser: code: 429: message: Too many browsers"), "x.fr").code).toBe("sature");
    const autre = expliquerErreur(new Error("quelque chose d'imprévu\npile"), "x.fr");
    expect(autre.code).toBe("etude");
    expect(autre.message).toContain("quelque chose d'imprévu");
    expect(autre.message).not.toContain("pile");
    const deja = new ErreurEtude("bloque", "m");
    expect(expliquerErreur(deja, "x.fr")).toBe(deja);
  });
});
