// Plafond du modèle dans les deux studios, côté API : ce que rend le détail d'un film, réglage validé, copies et exports
// (plafond gardé, compteur à zéro). Aucun réseau.
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerApi } from "../src/serveur/api";
import { creerApiWeb } from "../src/stockage/api-web";
import { stockageMemoire } from "../src/stockage/stockage";

const STORYBOARD = { da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null }, scenes: [{ type: "fin", duree: 6, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" }] };
const ligne = { date: "2026-12-23T10:00:00.000Z", quoi: "storyboard", poste: "claude", fournisseur: "anthropic", devise: "USD" };
const COUTS = { postes: [{ ...ligne, cout: 1.5, appelPaye: "a" }, { ...ligne, cout: 0, coutConnu: false, appelPaye: "b" }, { ...ligne, cout: 9 }] };
const FICHIERS = { "storyboard.json": STORYBOARD, "etude.json": { url: "https://demo.fr", titre: "Démo" }, "projet.json": { url: "https://demo.fr", brief: "Garde-moi" }, "couts.json": COUTS };
const JETON = "jeton-de-test-0123456789";

type Studio = { req: (chemin: string, init?: RequestInit) => Promise<Response>; lire: (film: string, f: string) => Promise<any>; poser: (f: string, texte: string) => Promise<void> };
async function local(): Promise<Studio> {
  const racine = mkdtempSync(join(tmpdir(), "ms-plafond-studio-"));
  mkdirSync(join(racine, "demo"));
  for (const [f, c] of Object.entries(FICHIERS)) writeFileSync(join(racine, "demo", f), JSON.stringify(c));
  const api = creerApi({ racine, jeton: JETON, lancer: () => {} });
  return {
    req: (chemin, init = {}) => api(new Request(`http://localhost${chemin}`, { ...init, headers: { "x-ms-jeton": JETON, "content-type": "application/json" } })),
    lire: async (film, f) => (existsSync(join(racine, film, f)) ? JSON.parse(readFileSync(join(racine, film, f), "utf8")) : null),
    poser: async (f, texte) => writeFileSync(join(racine, "demo", f), texte),
  };
}
async function web(): Promise<Studio> {
  const s = stockageMemoire();
  for (const [f, c] of Object.entries(FICHIERS)) await s.ecrire("demo", f, JSON.stringify(c));
  const api = creerApiWeb(s);
  return {
    req: async (chemin, init) => (await api(new Request(`http://studio.local${chemin}`, init)))!,
    lire: async (film, f) => { const b = await s.lire(film, f); return b ? JSON.parse(await b.text()) : null; },
    poser: async (f, texte) => { await s.ecrire("demo", f, texte); },
  };
}
const regler = (x: Studio, plafond: unknown) => x.req("/api/films/demo/plafond", { method: "PUT", body: JSON.stringify({ plafond }) });
const etat = async (x: Studio, film = "demo") => (await (await x.req(`/api/films/${film}`)).json()).plafondModele;
const avant = process.env.MS_PLAFOND_FILM;
afterEach(() => { if (avant === undefined) delete process.env.MS_PLAFOND_FILM; else process.env.MS_PLAFOND_FILM = avant; });

for (const [nom, ouvrir] of [["studio local", local], ["studio web", web]] as const) {
  describe(nom, () => {
    test("détail : seuls les appels payés comptent, prix inconnus dits ; réglage, 0, retour au défaut", async () => {
      const x = await ouvrir();
      expect(await etat(x)).toEqual({ depense: 1.5, inconnus: 1, plafond: 2, defaut: 2, propre: false });
      expect((await regler(x, 5)).status).toBe(200);
      expect(await x.lire("demo", "projet.json")).toEqual({ url: "https://demo.fr", brief: "Garde-moi", plafondModele: 5 });
      expect(await etat(x)).toMatchObject({ plafond: 5, propre: true });
      await regler(x, 0);
      expect(await etat(x)).toMatchObject({ plafond: 0, propre: true });
      await regler(x, null);
      expect(await x.lire("demo", "projet.json")).toEqual({ url: "https://demo.fr", brief: "Garde-moi" });
    });

    test("valeur invalide ou absente refusée, rien d'écrit ; projet.json abîmé dit, jamais écrasé", async () => {
      const x = await ouvrir();
      for (const v of [-1, "5", undefined, true]) {
        const r = await regler(x, v);
        expect([v, r.status]).toEqual([v, 400]);
      }
      expect(await x.lire("demo", "projet.json")).toEqual(FICHIERS["projet.json"]);
      await x.poser("projet.json", JSON.stringify({ plafondModele: "deux" }));
      expect(await etat(x)).toMatchObject({ plafond: null, propre: true, erreur: expect.stringContaining("invalide") });
      await x.poser("projet.json", "{");
      expect((await regler(x, 3)).status).toBe(400);
    });

    test("dupliquer, exporter puis importer : plafond gardé, compteur à zéro, provenance notée", async () => {
      const x = await ouvrir();
      await regler(x, 5);
      const copie = (await (await x.req("/api/films/demo/dupliquer", { method: "POST", body: "{}" })).json()).nom;
      const zip = await (await x.req("/api/films/demo/exporter")).blob();
      const importe = (await (await x.req("/api/films/importer?nom=repris", { method: "POST", body: zip })).json()).nom;
      for (const f of [copie, importe]) {
        expect(await etat(x, f)).toMatchObject({ depense: 0, inconnus: 0, plafond: 5, propre: true });
        expect((await x.lire(f, "couts.json")).provenance).toContain("de demo");
      }
      expect(await x.lire("demo", "couts.json")).toEqual(COUTS);
    });
  });
}

test("studio local : MS_PLAFOND_FILM est le défaut montré", async () => {
  process.env.MS_PLAFOND_FILM = "7";
  expect(await etat(await local())).toMatchObject({ plafond: 7, defaut: 7, propre: false });
});
