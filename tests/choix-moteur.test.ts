import { describe, expect, test } from "bun:test";
import { choisirMoteur, demandeFenetre } from "../src/rendu/choix-moteur";

// Lot 0.3 et décision W-9 : dans l'app, le film est rendu par le moteur web dans une fenêtre de l'app (Chromium
// d'Electron) ; le moteur serveur reste en secours. Hors de l'app, rien ne change (serveur par défaut, W2).
describe("choix du moteur de rendu", () => {
  test("CLI et MCP hors de l'app : serveur par défaut, web sur demande, sans secours", () => {
    expect(choisirMoteur({}, {})).toEqual({ moteur: "serveur", navigateur: "chrome", secours: false });
    expect(choisirMoteur({ moteur: "web", navigateur: "safari" }, {})).toEqual({ moteur: "web", navigateur: "safari", secours: false });
  });

  test("dans l'app : web dans la fenêtre de l'app, moteur serveur en secours", () => {
    const app = { MS_MOTEUR_RENDU: "web", MS_NAVIGATEUR: "electron", MS_BUREAU: "http://127.0.0.1:5000" };
    expect(choisirMoteur({}, app)).toEqual({ moteur: "web", navigateur: "electron", secours: true });
    // Demande explicite (studio : « rendu de secours ») : le serveur, sans repli.
    expect(choisirMoteur({ moteur: "serveur" }, app)).toEqual({ moteur: "serveur", navigateur: "electron", secours: false });
  });

  test("fenêtre de l'app demandée sans l'app : refus clair", () => {
    expect(() => choisirMoteur({ moteur: "web", navigateur: "electron" }, {})).toThrow(/app de bureau/);
  });

  test("moteur inconnu refusé", () => {
    expect(() => choisirMoteur({ moteur: "gpu" }, {})).toThrow(/serveur ou web/);
  });
});

describe("demande de fenêtre de rendu à l'app", () => {
  test("adresse de la page en mode automatique, avec la qualité ; jeton en en-tête", () => {
    const d = demandeFenetre({ MS_BUREAU: "http://127.0.0.1:5000", MS_BUREAU_JETON: "j".repeat(32) }, "http://127.0.0.1:6000", "4k");
    expect(d.url).toBe("http://127.0.0.1:5000/rendu");
    expect(d.init.method).toBe("POST");
    expect((d.init.headers as Record<string, string>)["x-ms-bureau"]).toBe("j".repeat(32));
    expect(JSON.parse(String(d.init.body))).toEqual({ page: "http://127.0.0.1:6000/?auto=1&qualite=4k" });
    // Lot 1.3 : témoin du serveur de rendu, page de référence du filigrane, page durcie.
    const r = demandeFenetre({ MS_BUREAU: "http://127.0.0.1:5000" }, "http://127.0.0.1:6000", "720p", { temoin: "a".repeat(48), mode: "reference" });
    expect(JSON.parse(String(r.init.body))).toEqual({ page: "http://127.0.0.1:6000/?reference=1&qualite=720p", temoin: "a".repeat(48) });
    const g = demandeFenetre({ MS_BUREAU: "http://127.0.0.1:5000" }, "http://127.0.0.1:6000", "720p", { durcir: true });
    expect(JSON.parse(String(g.init.body)).page).toBe("http://127.0.0.1:6000/?auto=1&qualite=720p&durcir=1");
  });
});
