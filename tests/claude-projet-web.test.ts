// Lot W7 : travaux Claude du studio web sur un stockage (mémoire ici, OPFS dans la page), dans les deux modes : clé du
// client (appel direct d'Anthropic, faux Anthropic des réponses écrites d'avance) et crédits (service dans ce
// processus, D1 simulé). Projet sans site → charte → storyboard avec scène libre (aperçu simulé, relecture) ; coûts
// dans couts.json et au grand livre ; retouche et annulation ; doublage ; marque de travail en cours.
import { describe, expect, test } from "bun:test";
import { creerClaudeCle } from "../src/claude/cle-commun";
import { creerClaudeWorker } from "../src/claude/worker-commun";
import { stockageMemoire, lireJson, lireTexte } from "../src/stockage/stockage";
import { lireCoutsProjet } from "../src/stockage/couts";
import { annulerProjet, avecTravail, creerProjetSansSite, doublerProjet, imagesDuProjet, retoucheProjet, storyboardProjet, travailEnCours, type ApercuWeb } from "../src/web/claude-projet";
import { CODE_LIBRE, LIGNE_RETOUCHEE, messageFactice, TITRE_LIBRE } from "../service/scripts/reponses-films";
import { creerService } from "../service/src/index";
import { crediter } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { d1Simule } from "./aides/d1-bun";
import { MODELES } from "../src/modeles";
import type { Film } from "../src/film/schema";

const CLE = "sk-ant-api03-" + "k".repeat(95);
const POLICE = new Blob([new Uint8Array([1, 2, 3])]);
const CORPS = { titre: "Atelier Dubois", brief: "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi." };

// Faux Anthropic : réponses écrites d'avance, requêtes gardées.
function fauxAnthropic() {
  const vues: { url: string; entetes: Record<string, string>; corps: { model: string; messages: { content: { type: string; text?: string }[] }[] } }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body));
    vues.push({ url, entetes: init.headers as Record<string, string>, corps });
    const prompt = corps.messages[0].content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("\n");
    return Response.json(messageFactice(corps.model, prompt));
  }) as unknown as typeof fetch;
  return { f, vues };
}

// Aperçu simulé : trois PNG d'un pixel, aucune erreur.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const apercus: { nom: string; index: number; code?: string }[] = [];
const apercu: ApercuWeb = async (nom, f, index, formats) => {
  apercus.push({ nom, index, code: (f.scenes[index] as { code?: string }).code });
  return { images: [0.2, 0.6, 0.95].map((part) => ({ format: formats[0], part, png: new Blob([PNG], { type: "image/png" }) })), erreurs: [] };
};

async function verifierFilm(s: ReturnType<typeof stockageMemoire>, nom: string) {
  const f = await lireJson<Film>(s, nom, "storyboard.json");
  expect(f!.scenes.map((x) => x.type)).toEqual(["accroche", "libre", "fin"]);
  const libre = f!.scenes[1] as Extract<Film["scenes"][number], { type: "libre" }>;
  expect(libre.fichier).toMatch(/^libres\/02-[a-z0-9-]+\.tsx$/);
  expect(libre.props).toEqual({ titre: TITRE_LIBRE });
  expect(await lireTexte(s, nom, libre.fichier!)).toBe(CODE_LIBRE);
  expect(JSON.stringify(f)).not.toContain('"code"');
  expect(await lireTexte(s, nom, "STORYBOARD.md")).toContain("| libre |");
  const etude = await lireJson<{ charteSujet?: boolean; palette: { accent: string } }>(s, nom, "etude.json");
  expect(etude!.charteSujet).toBe(true);
  expect(etude!.palette.accent).toBe("#c2410c");
  expect(f!.da.accent).toBe("#c2410c");
  // Images de l'aperçu rangées dans le projet, relues par Claude.
  expect((await s.lister(nom)).filter((x) => x.chemin.startsWith("libres/.essais/")).length).toBe(3);
  return f!;
}

describe("studio web, mode « clé du client »", () => {
  test("brief seul → charte → storyboard avec scène libre ; appels directs à Anthropic ; coûts dans couts.json", async () => {
    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, CORPS, POLICE, MODELES);
    expect(nom).toBe("atelier-dubois");
    expect(await s.lire(nom, "polices/figtree-variable.woff2")).not.toBeNull();
    const a = fauxAnthropic();
    const claude = creerClaudeCle({ cle: async () => CLE, navigateur: true, fetch: a.f, images: imagesDuProjet(s, () => nom) });
    const journal: string[] = [];
    await storyboardProjet({ s, nom, claude, apercu, journal: (l) => journal.push(l) });
    await verifierFilm(s, nom);
    // charte, storyboard, libre, relecture : quatre appels directs, avec l'en-tête du navigateur et la clé.
    expect(a.vues.map((v) => v.url)).toEqual(Array(4).fill("https://api.anthropic.com/v1/messages"));
    expect(a.vues.every((v) => v.entetes["x-api-key"] === CLE && v.entetes["anthropic-dangerous-direct-browser-access"] === "true")).toBe(true);
    // La relecture reçoit les trois images de l'aperçu, jointes.
    expect(a.vues[3].corps.messages[0].content.filter((b) => b.type === "image").length).toBe(3);
    const c = await lireCoutsProjet(s, nom);
    expect(c.postes.map((p) => p.route)).toEqual(["charte", "storyboard", "libre", "relecture"]);
    expect(c.postes.every((p) => p.fournisseur === "API Anthropic (clé personnelle)" && p.cout > 0 && p.poste === "claude")).toBe(true);
    expect(journal.some((l) => l.includes("scène libre 2 acceptée"))).toBe(true);
  });

  test("retouche d'une scène, historique, annulation ; doublage en anglais dans une copie", async () => {
    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, CORPS, POLICE, MODELES);
    const a = fauxAnthropic();
    const claude = creerClaudeCle({ cle: CLE, navigateur: true, fetch: a.f, images: imagesDuProjet(s, () => nom) });
    await storyboardProjet({ s, nom, claude, apercu });
    const r = await retoucheProjet({ s, nom, claude, apercu }, 0, "une accroche plus proche du client");
    expect((r.scene as { lignes: string[] }).lignes[0]).toBe(LIGNE_RETOUCHEE);
    expect((await s.lister(nom)).filter((x) => x.chemin.startsWith("historique/")).length).toBe(1);
    await expect(retoucheProjet({ s, nom, claude }, 0, "passe le film en 9:16")).rejects.toThrow(/format/);
    expect(await annulerProjet(s, nom)).toBe("modification annulée (scène 1)");
    expect((await lireJson<Film>(s, nom, "storyboard.json"))!.scenes[0]).toMatchObject({ lignes: ["Un atelier de quartier", "qui répare ce qui compte."] });
    expect(await lireJson<object[]>(s, nom, "demandes.json")).toMatchObject([{ scene: 1, texte: "une accroche plus proche du client", etat: "annulee" }]);
    const copie = await doublerProjet({ s, nom, claude }, "en");
    expect(copie).toBe("atelier-dubois-en");
    expect((await lireJson<{ langue: string }>(s, copie, "projet.json"))!.langue).toBe("en");
    expect((await lireCoutsProjet(s, copie)).postes.map((p) => p.route)).toEqual(["doublage"]);
    expect(await s.lire(copie, "historique/x")).toBeNull();
  });
});

describe("studio web, mode crédits (service local, faux Anthropic)", () => {
  test("storyboard et scène libre par le Worker : aucune clé vers le service, crédits débités, coûts au projet et dans D1", async () => {
    const db = d1Simule();
    // Crédits offerts à l'ouverture (lot 1.3) coupés : le solde attendu est tenu à la main.
    const env: Env = { DB: db, ENV: "local", CREDITS_OFFERTS: "0", STUDIO_ORIGINES: "http://studio.test" };
    const a = fauxAnthropic();
    const service = creerService(a.f);
    const versService: { url: string; init: RequestInit }[] = [];
    const appelService = (async (url: string, init: RequestInit = {}) => { versService.push({ url, init }); return service.fetch(new Request(url, init), env); }) as unknown as typeof fetch;
    await appelService("http://svc/v1/connexion", { method: "POST", body: JSON.stringify({ email: "w7@exemple.fr" }) });
    const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
    const { session } = await (await appelService("http://svc/v1/connexion/verifier", { method: "POST", body: JSON.stringify({ jeton }) })).json() as { session: string };
    await crediter(db, "w7@exemple.fr", 50, "depart");
    versService.length = 0;

    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, CORPS, POLICE, MODELES);
    const claude = creerClaudeWorker({ url: "http://svc", jeton: session, fetch: appelService, images: imagesDuProjet(s, () => nom) });
    await storyboardProjet({ s, nom, claude, apercu });
    await verifierFilm(s, nom);
    // Quatre requêtes au service, aucune ne porte de clé Anthropic ; le service appelle Anthropic avec sa clé à lui.
    expect(versService.map((v) => new URL(v.url).pathname)).toEqual(["/v1/claude/charte", "/v1/claude/storyboard", "/v1/claude/libre", "/v1/claude/relecture"]);
    for (const v of versService) {
      expect(Object.keys(v.init.headers as Record<string, string>).map((k) => k.toLowerCase())).not.toContain("x-api-key");
      expect(String(v.init.body)).not.toMatch(/sk-ant-/);
    }
    expect(a.vues.every((v) => v.entetes["x-api-key"] === "local-sans-cle" && !v.entetes["anthropic-dangerous-direct-browser-access"])).toBe(true);
    // Coûts : couts.json du projet et grand livre du service (charte 1, storyboard 3, libre 2, relecture 1 = 7 crédits).
    const c = await lireCoutsProjet(s, nom);
    expect(c.postes.map((p) => [p.route, p.fournisseur])).toEqual(["charte", "storyboard", "libre", "relecture"].map((r) => [r, "Worker Motion-Studio (crédits)"]));
    const appels = db.sqlite.query("SELECT route, etat, credits, cout_usd FROM appels ORDER BY date").all() as { route: string; etat: string; credits: number; cout_usd: number }[];
    expect(appels.map((x) => [x.route, x.etat, x.credits])).toEqual([["charte", "fait", 1], ["storyboard", "fait", 3], ["libre", "fait", 2], ["relecture", "fait", 1]]);
    expect(c.postes.map((p) => Math.round(p.cout * 1e9))).toEqual(appels.map((x) => Math.round(x.cout_usd * 1e9)));
    const solde = (db.sqlite.query("SELECT solde FROM comptes WHERE email = 'w7@exemple.fr'").get() as { solde: number }).solde;
    expect(solde).toBe(43);
  });
});

describe("travail en cours dans le projet", () => {
  test("marque et journal pendant le travail, retirée à la fin ; second travail refusé ; marque abandonnée ignorée", async () => {
    const s = stockageMemoire();
    await s.ecrire("p", "etude.json", "{}");
    let vu: unknown = null;
    await avecTravail(s, "p", "génération", async (journal) => {
      journal("storyboard : essai 1/3, appel à Claude…");
      vu = await travailEnCours(s, "p");
      await expect(avecTravail(s, "p", "scène libre", async () => 1)).rejects.toThrow(/déjà en cours/);
    });
    expect(vu).toMatchObject({ type: "génération" });
    expect(await travailEnCours(s, "p")).toBeNull();
    expect(await lireTexte(s, "p", "travail.log")).toContain("essai 1/3");
    await s.ecrire("p", "web/travail.json", JSON.stringify({ type: "x", debut: "", maj: Date.now() - 60_000 }));
    expect(await travailEnCours(s, "p")).toBeNull();
    expect(await avecTravail(s, "p", "y", async () => 2)).toBe(2);
  });
});
