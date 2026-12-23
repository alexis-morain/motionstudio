// Plafond par film branché : choisirClaude (moteur) et travaux du studio web, arrêt des boucles d'essais, ce qui est déjà
// écrit reste, doublage noté au bon endroit. fetch simulé partout, aucune dépense.
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appelerEtNoter, choisirClaude } from "../src/claude";
import { creerClaudeCle } from "../src/claude/cle-commun";
import { avecPlafond, depenseModele, lirePlafondTexte } from "../src/claude/plafond";
import { copierFilm } from "../src/copier";
import { lireCouts } from "../src/couts";
import { film, type Film } from "../src/film/schema";
import { traduireLigneJournal, traduireMessage } from "../src/i18n/moteur";
import { doublerFilm } from "../src/langue/doubler";
import { MODELES } from "../src/modeles";
import { lireCoutsProjet, noterCoutProjet } from "../src/stockage/couts";
import { lireJson, lireTexte, stockageMemoire } from "../src/stockage/stockage";
import { genererStoryboard } from "../src/storyboard/generer";
import { creerProjetSansSite, doublerProjet, imagesDuProjet, storyboardProjet } from "../src/web/claude-projet";
import { messageFactice } from "../service/scripts/reponses-films";

const vraiFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = vraiFetch; });
const ENV = { MS_CLAUDE: "cle", MS_CLE_ANTHROPIC: "sk-ant-api03-" + "k".repeat(95) };
const CHARTE = { titre: "Atelier", brief: "Un atelier de menuiserie à Tours." };

// Faux Anthropic : la réponse donnée, 100 000 jetons de sortie facturés ; `avant` voit le prompt avant de répondre.
function simuler(reponse?: string, avant: (prompt: string) => void = () => {}) {
  const prompts: string[] = [];
  const f = (async (_: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body));
    const prompt = corps.messages[0].content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("\n");
    prompts.push(prompt);
    avant(prompt);
    const m = messageFactice(corps.model, reponse === undefined ? prompt : "Tu relis une scène");
    return Response.json(reponse === undefined ? m : { ...m, content: [{ type: "text", text: reponse }], usage: { input_tokens: 10, output_tokens: 100_000 } });
  }) as unknown as typeof fetch;
  globalThis.fetch = f;
  return { f, prompts };
}
function dossier(projet: object = {}) {
  const d = mkdtempSync(join(tmpdir(), "ms-plafond-"));
  writeFileSync(join(d, "projet.json"), JSON.stringify(projet));
  return d;
}
const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const FIN = { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };

describe("moteur", () => {
  test("projet.json, puis MS_PLAFOND_FILM : refus sans aucun appel réseau", async () => {
    const { prompts } = simuler("{}");
    for (const [d, env] of [[dossier({ plafondModele: 0.0001 }), ENV], [dossier(), { ...ENV, MS_PLAFOND_FILM: "0.0001" }]] as const) {
      await expect(choisirClaude(d, env).appeler("charte", CHARTE)).rejects.toMatchObject({ code: "plafond-film", definitive: true });
    }
    const abime = dossier();
    writeFileSync(join(abime, "projet.json"), "{");
    await expect(choisirClaude(abime, ENV).appeler("charte", CHARTE)).rejects.toMatchObject({ code: "plafond-invalide" });
    await expect(choisirClaude(dossier({ plafondModele: -2 }), ENV).appeler("charte", CHARTE)).rejects.toThrow("invalide dans projet.json");
    expect(prompts).toEqual([]);
  });

  test("la ligne notée porte l'appel et compte au tour suivant, même dans un autre Claude", async () => {
    const { prompts } = simuler("{}");
    const d = dossier();
    await appelerEtNoter(choisirClaude(d, ENV), "charte", CHARTE, { quoi: "charte", dossier: d });
    const depense = depenseModele(lireCouts(d));
    expect(depense).toBeGreaterThan(0);
    writeFileSync(join(d, "projet.json"), JSON.stringify({ plafondModele: depense }));
    await expect(choisirClaude(d, ENV).appeler("charte", CHARTE)).rejects.toMatchObject({ code: "plafond-film" });
    expect(prompts).toHaveLength(1);
  });

  test("abonnement, service, MCP, local et fournisseur local : aucun plafond posé", () => {
    for (const env of [{}, { MS_CLAUDE: "cli-client" }, { MS_CLAUDE: "mcp" }, { MS_CLAUDE: "chatgpt" }, { MS_CLAUDE: "worker", MS_WORKER_URL: "https://s.test", MS_WORKER_JETON: "j" },
      { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "ollama", MS_MODELE_STANDARD: "m" }]) expect(choisirClaude(dossier(), env).prevoir).toBeUndefined();
    expect(choisirClaude(dossier(), ENV).prevoir).toBeDefined();
  });

  test("copie d'un film : plafond gardé, compteur à zéro", async () => {
    simuler("{}");
    const d = dossier({ plafondModele: 5 });
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(film.parse({ da, scenes: [FIN] })));
    await appelerEtNoter(choisirClaude(d, ENV), "charte", CHARTE, { quoi: "charte", dossier: d });
    const c = `${d}-copie`;
    copierFilm(d, c, { format: "9:16" });
    expect(JSON.parse(readFileSync(join(c, "projet.json"), "utf8")).plafondModele).toBe(5);
    expect(depenseModele(lireCouts(c))).toBe(0);
  });

  test("doublage refusé en cours d'essais : une seule reprise arrêtée, les essais payés restent dans l'original, pas de copie", async () => {
    const d = dossier();
    const { prompts } = simuler("illisible", () => writeFileSync(join(d, "projet.json"), JSON.stringify({ plafondModele: 0.01 })));
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(film.parse({ da, scenes: [FIN] })));
    await expect(doublerFilm(d, `${d}-en`, "en", choisirClaude(d, ENV))).rejects.toMatchObject({ code: "plafond-film" });
    expect(prompts).toHaveLength(1);
    expect(lireCouts(d).postes.map((p) => p.route)).toEqual(["doublage"]);
    expect(existsSync(`${d}-en`)).toBe(false);
  });

  test("plafond atteint pendant une scène libre : pas de second storyboard, le premier est gardé", async () => {
    const d = dossier();
    writeFileSync(join(d, "etude.json"), JSON.stringify({ url: "https://atelier.fr", langue: "fr", titre: "Atelier", description: "", h1: "", h2: [], boutons: [],
      paragraphes: [], texteSource: "Atelier de menuiserie à Tours.", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
    const { prompts } = simuler(JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Un atelier à Tours."] },
      { type: "libre", duree: 5, intention: "Un tableau des chantiers de l'atelier, une carte passe en Fait", repli: { type: "accroche", duree: 3, lignes: ["Chaque chantier suivi."] } }, FIN] }),
    () => writeFileSync(join(d, "projet.json"), JSON.stringify({ plafondModele: 0.01 })));
    await expect(genererStoryboard(d, "", choisirClaude(d, ENV), undefined, async () => [])).rejects.toMatchObject({ code: "plafond-film" });
    expect(prompts).toHaveLength(1);
    const f = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")) as Film;
    expect(f.scenes.map((s) => s.type)).toEqual(["accroche", "libre", "fin"]);
  });
});

describe("prix inconnu, réponses perdues, plusieurs processus", () => {
  const brancher = (repondre: () => Response | Promise<Response>) => {
    let envois = 0;
    globalThis.fetch = (async (url: string) => { if (String(url).endsWith("/models")) return Response.json({ data: [] }); envois++; return repondre(); }) as unknown as typeof fetch;
    return () => envois;
  };
  const FW = { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "fireworks", MS_CLE_FIREWORKS: "k", MS_MODELE_STANDARD: "modele-hors-table" };
  const chat = (extra: object) => Response.json({ model: "m", choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 10 }, ...extra });

  test("prix inconnu : les coûts annoncés arrêtent le film au plafond", async () => {
    const envois = brancher(() => chat({ usage: { prompt_tokens: 10, completion_tokens: 10, cost: 1 } }));
    const d = dossier();
    const un = () => appelerEtNoter(choisirClaude(d, FW), "charte", CHARTE, { quoi: "charte", dossier: d });
    await un(); await un();
    const e = await un().catch((x) => x) as Error;
    expect(e).toMatchObject({ code: "plafond-film", definitive: true });
    expect(envois()).toBe(2);
    expect(traduireMessage(e.message, "en")).toMatch(/^film spending cap reached: \$2\.00 spent or in progress, the price of modele-hors-table is unknown, cap of \$2\.00\. Raise it/);
  });

  test("réponse 200 sans choices, ou connexion coupée après l'envoi : comptée au plus ; jamais ouverte : rien", async () => {
    const coupee = () => { throw Object.assign(new Error("socket"), { code: "ECONNRESET" }); };
    for (const repondre of [() => Response.json({}), () => new Response("<html>"), coupee]) {
      const envois = brancher(repondre);
      const d = dossier();
      await expect(choisirClaude(d, { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai", MS_CLE_OPENAI: "k" }).appeler("charte", CHARTE)).rejects.toMatchObject({ perdue: true });
      expect(envois()).toBe(1);
      expect(depenseModele(lireCouts(d))).toBeGreaterThan(0);
    }
    brancher(() => { throw Object.assign(new Error("refus"), { code: "ConnectionRefused" }); });
    const d = dossier();
    await expect(choisirClaude(d, ENV).appeler("charte", CHARTE)).rejects.toThrow("refus");
    expect(lireCouts(d).postes).toEqual([]);
    expect(existsSync(join(d, ".couts-en-cours.json"))).toBe(false);
  });

  test("réponse sans consommation annoncée, ou Anthropic sans contenu : comptée au plus ; erreur dite en 200 : rien", async () => {
    const OPENAI = { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai", MS_CLE_OPENAI: "k" };
    brancher(() => chat({ usage: undefined }));
    const d = dossier();
    await appelerEtNoter(choisirClaude(d, OPENAI), "charte", CHARTE, { quoi: "charte", dossier: d });
    expect(depenseModele(lireCouts(d))).toBeGreaterThan(0);

    brancher(() => Response.json({}));
    const a = dossier();
    await expect(choisirClaude(a, ENV).appeler("charte", CHARTE)).rejects.toMatchObject({ perdue: true });
    expect(depenseModele(lireCouts(a))).toBeGreaterThan(0);

    brancher(() => Response.json({ error: { type: "x", message: "non" } }));
    const b = dossier();
    await expect(choisirClaude(b, ENV).appeler("charte", CHARTE)).rejects.toThrow("API Anthropic : non");
    expect(lireCouts(b).postes).toEqual([]);
  });

  test("processus tués en plein verrou : les autres reprennent aussitôt, sans perdre de ligne", async () => {
    const d = dossier();
    const src = JSON.stringify(join(import.meta.dir, "../src/couts.ts"));
    const tenir = `import { Database } from "bun:sqlite"; const b = new Database(${JSON.stringify(join(d, ".couts.sqlite"))}, { create: true }); b.run("BEGIN EXCLUSIVE"); console.log("pris"); setInterval(() => b.inTransaction, 1000);`; // `b` reste cité : ramassé, il lâcherait le verrou;
    const mort = Bun.spawn([process.execPath, "-e", tenir], { stdout: "pipe" });
    await mort.stdout.getReader().read();
    const code = `import { noterCouts } from ${src}; for (let i = 0; i < 10; i++) noterCouts(${JSON.stringify(d)}, { quoi: "x", poste: "claude", fournisseur: "f", cout: 0.01, devise: "USD" });`;
    const ps = Array.from({ length: 8 }, () => Bun.spawn([process.execPath, "-e", code], { stderr: "inherit" }));
    try {
      await Bun.sleep(1500);
      expect(lireCouts(d).postes).toEqual([]); // tenu : personne n'écrit
    } finally { mort.kill("SIGKILL"); }
    expect(await Promise.all(ps.map((p) => p.exited))).toEqual(Array(8).fill(0));
    expect(lireCouts(d).postes).toHaveLength(80);
  }, 60_000);

  test("processus concurrents : aucune ligne perdue, et l'appel en cours de l'un compte pour l'autre", async () => {
    const d = dossier();
    const src = join(import.meta.dir, "../src/couts.ts");
    const code = `import { noterCouts } from ${JSON.stringify(src)}; for (let i = 0; i < 25; i++) noterCouts(${JSON.stringify(d)}, { quoi: "x", poste: "claude", fournisseur: "f", cout: 0.01, devise: "USD" });`;
    const ps = [0, 1, 2, 3].map(() => Bun.spawn([process.execPath, "-e", code], { stderr: "inherit" }));
    expect(await Promise.all(ps.map((p) => p.exited))).toEqual([0, 0, 0, 0]);
    expect(lireCouts(d).postes).toHaveLength(100);

    const { prompts } = simuler("{}");
    const autre = Bun.spawn(["sleep", "60"]);
    try {
      writeFileSync(join(d, ".couts-en-cours.json"), JSON.stringify({ a: { cout: 1.9999, pid: autre.pid } }));
      await expect(choisirClaude(d, ENV).appeler("charte", CHARTE)).rejects.toMatchObject({ code: "plafond-film" });
      expect(prompts).toHaveLength(0);
    } finally { autre.kill(); await autre.exited; }
    await choisirClaude(d, ENV).appeler("charte", CHARTE); // processus mort : sa réservation tombe
    expect(prompts).toHaveLength(1);
  }, 60_000);
});

describe("studio web", () => {
  const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
  async function projet() {
    const s = stockageMemoire();
    const nom = await creerProjetSansSite(s, { titre: `Atelier ${Math.random().toString(36).slice(2, 8)}`, brief: "Un atelier de réparation de meubles et de vélos à Tours, ouvert le samedi." }, new Blob([new Uint8Array([1])]), MODELES);
    const regler = async (plafondModele: number) => s.ecrire(nom, "projet.json", JSON.stringify({ ...(await lireJson<object>(s, nom, "projet.json")), plafondModele }));
    const { f, prompts } = simuler();
    const claude = avecPlafond(creerClaudeCle({ cle: "k", navigateur: true, fetch: f, images: imagesDuProjet(s, () => nom) }), {
      film: nom, journal: () => {}, noter: (l) => noterCoutProjet(s, nom, l),
      lire: async () => ({ plafond: lirePlafondTexte(await lireTexte(s, nom, "projet.json")), couts: await lireCoutsProjet(s, nom) }),
    });
    const apercu = async () => ({ images: [0.2, 0.6, 0.95].map((part) => ({ format: "16:9" as const, part, png: new Blob([PNG], { type: "image/png" }) })), erreurs: [] });
    return { s, nom, regler, prompts, claude, apercu };
  }

  test("toutes les routes du storyboard portent l'appel, relecture comprise ; le doublage compte dans la copie, qui garde le plafond", async () => {
    const p = await projet();
    await p.regler(5);
    await storyboardProjet(p);
    const { postes } = await lireCoutsProjet(p.s, p.nom);
    expect(postes.map((x) => x.route)).toEqual(["charte", "storyboard", "libre", "relecture"]);
    expect(postes.every((x) => x.appelPaye)).toBe(true);
    const avant = depenseModele({ postes });
    const copie = await doublerProjet(p, "en");
    expect(depenseModele(await lireCoutsProjet(p.s, p.nom))).toBe(avant);
    const c = await lireCoutsProjet(p.s, copie);
    expect(c.postes.map((x) => [x.route, !!x.appelPaye])).toEqual([["doublage", true]]);
    expect((await lireJson<{ plafondModele: number }>(p.s, copie, "projet.json"))!.plafondModele).toBe(5);
  });

  test("plafond atteint à la scène libre : un seul storyboard payé, gardé", async () => {
    const p = await projet();
    await expect(storyboardProjet({ ...p, claude: { ...p.claude, appeler: async (route, donnees, o) => {
      if (route === "libre") await p.regler(0.0001);
      return p.claude.appeler(route, donnees, o);
    } } })).rejects.toMatchObject({ code: "plafond-film" });
    expect(p.prompts).toHaveLength(2); // charte, storyboard
    expect((await lireJson<Film>(p.s, p.nom, "storyboard.json"))!.scenes.map((x) => x.type)).toEqual(["accroche", "libre", "fin"]);
  });
});

test("messages traduits en anglais", async () => {
  simuler("{}");
  const e = await choisirClaude(dossier({ plafondModele: 0.0001 }), ENV).appeler("charte", CHARTE).catch((x) => x) as Error;
  const en = traduireMessage(e.message, "en");
  expect(en).toMatch(/^film spending cap reached: \$0\.00 spent or in progress, this call estimated at up to \$[\d.]+, cap of \$0\.0001\. Raise it/);
  expect(traduireLigneJournal(`erreur : ${e.message}`, "en")).toBe(`error: ${en}`);
  expect(traduireLigneJournal("erreur : tout autre chose", "en")).toBe("erreur : tout autre chose");
  const i = await choisirClaude(dossier({ plafondModele: "deux" }), ENV).appeler("charte", CHARTE).catch((x) => x) as Error;
  expect(traduireMessage(i.message, "en")).toContain("invalid AI model cap in projet.json (plafondModele)");
  expect(traduireLigneJournal("  avertissement : prix de m-9 inconnu, le plafond de dépense du film ne compte que les coûts annoncés par le fournisseur", "en")).toContain("the price of m-9 is unknown");
  expect(traduireLigneJournal("  storyboard gardé, scènes libres à écrire", "en")).toContain("storyboard kept");
});
