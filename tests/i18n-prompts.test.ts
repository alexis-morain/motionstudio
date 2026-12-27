// Lot 1.4 : ce que Claude écrit pour l'utilisateur (fiche d'une référence, relecture d'une scène libre, intention
// simplifiée et sa raison, métadonnées de bibliothèque) suit la langue de l'interface ; sans elle, le prompt ne change
// pas (français). La langue du film reste à part. Le moteur la reçoit du studio (MS_LANGUE_INTERFACE).
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { construirePrompt } from "../src/prompts";
import { avecLangueInterface } from "../src/claude";
import type { Claude } from "../src/claude/types";
import { creerApi } from "../src/serveur/api";

const plans = [{ debut: 0, fin: 2, image: "ref/1.jpg" }, { debut: 2, fin: 4, image: "ref/2.jpg" }];
const film = {
  da: { fond: "#fff", texte: "#111", accent: "#f50" }, format: "16:9",
  scenes: [{ type: "libre", duree: 5, intention: "Une barre de recherche qui se remplit", props: {} }],
} as never;
const relance = { precedents: ["trop chargé"], derniere: "bloc vide", simplifier: true };

describe("prompts : langue de l'interface", () => {
  test("sans langue ou en français, les prompts ne changent pas", () => {
    const routes = [
      ["fiche", { plans }], ["relecture", { images: [{ chemin: "a.png", format: "16:9", part: 0.5 }], intention: "x" }],
      ["libre", { film, index: 0, etude: {}, brief: "", relance }], ["bibliotheque", { code: "x", props: {}, intention: "y" }],
    ] as const;
    for (const [route, d] of routes) {
      expect(construirePrompt(route, { ...d, langueInterface: "fr" } as never)).toBe(construirePrompt(route, d as never));
    }
    expect(construirePrompt("fiche", { plans })).toContain("Français clair, sans formules creuses.");
  });

  test("en anglais : chaque texte destiné à l'utilisateur est demandé en anglais", () => {
    expect(construirePrompt("fiche", { plans, langueInterface: "en" })).toContain("Écris les textes de la fiche en anglais");
    expect(construirePrompt("fiche", { plans, langueInterface: "en" })).not.toContain("Français clair");
    expect(construirePrompt("relecture", { images: [{ chemin: "a.png", format: "16:9", part: 0.5 }], intention: "x", langueInterface: "en" } as never))
      .toContain("Écris les défauts et les remarques en anglais");
    expect(construirePrompt("directions", { sources: "Menuiserie.", nombre: 3, deja: [], actuelle: "{}", langueInterface: "en" })).toContain("Écris « nom » et « raison » en anglais");
    const libre = construirePrompt("libre", { film, index: 0, etude: {}, brief: "", relance, langueInterface: "en" } as never);
    expect(libre).toContain("Écris « intention » et « raison » en anglais");
    expect(construirePrompt("bibliotheque", { code: "x", props: {}, intention: "y", langueInterface: "en" })).toContain("Écris « resume » et les « description » en anglais");
  });

  test("le moteur pose la langue reçue sur les données de chaque route (toutes les branches, Worker compris)", async () => {
    const vues: unknown[] = [];
    const base: Claude = { branche: "fonction", appeler: async (_r, d) => { vues.push(d); return { texte: "{}", modele: "m", jetons: { entree: 0, sortie: 0 }, cout: 0, fournisseur: "f" }; } };
    await avecLangueInterface(base, { MS_LANGUE_INTERFACE: "en" }).appeler("fiche", { plans });
    await avecLangueInterface(base, {}).appeler("fiche", { plans });
    await avecLangueInterface(base, { MS_LANGUE_INTERFACE: "de" }).appeler("fiche", { plans });
    expect(vues).toEqual([{ plans, langueInterface: "en" }, { plans }, { plans }]);
  });

  test("le studio local transmet la langue de l'interface au travail qu'il lance", async () => {
    const racine = mkdtempSync(join(tmpdir(), "ms-langue-"));
    mkdirSync(join(racine, "demo"));
    writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify({ da: { fond: "#fff", texte: "#111", accent: "#f50" }, format: "16:9", scenes: [{ type: "fin", duree: 6, marque: "M", phrase: "Une phrase.", cta: "m.fr" }] }));
    const lances: [string[], Record<string, string> | undefined][] = [];
    const jeton = "jeton-du-test-de-langue-01";
    const api = creerApi({ racine, jeton, lancer: (a, _fin, env) => { lances.push([a, env]); } });
    const poster = (langue?: string) => api(new Request("http://127.0.0.1/api/films/demo/lint", { method: "POST", body: "{}",
      headers: { "content-type": "application/json", "x-ms-jeton": jeton, ...(langue ? { "x-ms-langue": langue } : {}) } }));
    expect((await poster("en")).status).toBe(202);
    expect(lances.at(-1)![1]).toEqual({ MS_LANGUE_INTERFACE: "en" });
  });
});

describe("langue de l'interface invalide : ignorée", () => {
  const routes = [
    ["fiche", { plans }], ["relecture", { images: [{ chemin: "a.png", format: "16:9", part: 0.5 }], intention: "x" }],
    ["libre", { film, index: 0, etude: {}, brief: "", relance }], ["bibliotheque", { code: "x", props: {}, intention: "y" }],
  ] as const;
  for (const mauvaise of ["x", "EN", "", { en: true }, ["en"], 1, null]) {
    test(`langueInterface = ${JSON.stringify(mauvaise)} : prompt français d'avant, jamais « en undefined »`, () => {
      for (const [route, d] of routes) {
        const p = construirePrompt(route, { ...d, langueInterface: mauvaise } as never);
        expect(p).toBe(construirePrompt(route, d as never));
        expect(p).not.toContain("undefined");
      }
    });
  }

  test("côté service : données d'une route avec une langue invalide, prompt envoyé à Anthropic sans « undefined »", async () => {
    const { creerService } = await import("../service/src/index");
    const { crediter } = await import("../service/src/grand-livre");
    const { claudeWorker } = await import("../src/claude/worker");
    const { d1Simule } = await import("./aides/d1-bun");
    const prompts: string[] = [];
    const anthropic = (async (_u: string, i: RequestInit) => {
      const c = JSON.parse(String(i.body));
      prompts.push(JSON.stringify(c.messages));
      return new Response(JSON.stringify({ model: c.model, content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }));
    }) as unknown as typeof fetch;
    const db = d1Simule();
    const env = { DB: db, ENV: "local", ANTHROPIC_API_KEY: "sk-organisation" } as never;
    const service = creerService(anthropic);
    const post = (c: string, corps: unknown) => service.fetch(new Request(`http://service${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } }), env);
    await post("/v1/connexion", { email: "langue@exemple.fr" });
    const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
    const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
    await crediter(db, "langue@exemple.fr", 50, "depart");
    const moteur = claudeWorker({ url: "http://service", jeton: session, fetch: ((u: string, i: RequestInit) => service.fetch(new Request(u, i), env)) as unknown as typeof fetch });
    await moteur.appeler("bibliotheque", { code: "x", props: {}, intention: "y", langueInterface: "x" } as never);
    await moteur.appeler("bibliotheque", { code: "x", props: {}, intention: "y", langueInterface: { en: 1 } } as never);
    expect(prompts.length).toBe(2);
    for (const p of prompts) { expect(p).not.toContain("undefined"); expect(p).not.toContain("en anglais"); }
  });
});
