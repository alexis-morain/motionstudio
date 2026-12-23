// Branche « fournisseur » du moteur (lot F2) : config par l'environnement et projet.json, appels, capacités avant l'appel,
// profil OpenRouter, relecture sautée sans vision, état dans les réglages, coûts inconnus. Aucun appel réseau réel.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brancheChoisie, choisirClaude, ligneDeCout } from "../src/claude";
import { claudeFournisseur, lireConfigFournisseur, reinitialiserProfilsOpenRouter } from "../src/claude/fournisseur";
import { BRANCHES, ErreurClaude } from "../src/claude/types";
import { etatClaude, coutsDesFilms } from "../src/serveur/listes";
import { film } from "../src/film/schema";
import { ecrireSceneLibre, type Outils } from "../src/libre/generer";

const tmp = () => mkdtempSync(join(tmpdir(), "ms-fourn-"));
const projet = (contenu: unknown) => { const d = tmp(); writeFileSync(join(d, "projet.json"), JSON.stringify(contenu)); return d; };
const CHARTE = { titre: "Atelier de menuiserie", brief: "Du bois" };
const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const FILM = film.parse({ da: DA, scenes: [{ type: "libre", duree: 5, intention: "Un tableau kanban des chantiers de l'atelier" }, { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois.", cta: "Visitez" }] });
const LIBRE = { film: FILM, index: 0, etude: { texteSource: "Atelier à Tours.", titre: "Atelier", description: "", url: "https://atelier.fr" }, brief: "" } as never;
const RETOUCHE = { film: FILM, index: 1, demande: "plus court", sources: "Atelier" };

type Vu = { url: string; init: RequestInit };
const rep = (texte: string, usage: Record<string, unknown> = { prompt_tokens: 100, completion_tokens: 20 }) =>
  new Response(JSON.stringify({ model: "modele-renvoye", choices: [{ message: { content: texte }, finish_reason: "stop" }], usage }), { status: 200 });
const faux = (reponses: (Response | (() => Response))[], vus: Vu[] = []): typeof fetch => (async (url: string, init: RequestInit) => {
  vus.push({ url: String(url), init });
  const r = reponses.length > 1 ? reponses.shift()! : reponses[0];
  return typeof r === "function" ? r() : r.clone();
}) as unknown as typeof fetch;
const corps = (v: Vu) => JSON.parse(String(v.init.body));

describe("configuration", () => {
  test("la branche existe, par l'environnement ou projet.json", () => {
    expect(BRANCHES).toContain("fournisseur");
    expect(brancheChoisie(undefined, { MS_CLAUDE: "fournisseur" })).toBe("fournisseur");
    expect(brancheChoisie(projet({ claude: "fournisseur" }), {})).toBe("fournisseur");
    expect(choisirClaude(undefined, { MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai", MS_CLE_OPENAI: "k" }).branche).toBe("fournisseur");
  });
  test("variables d'environnement", () => {
    const c = lireConfigFournisseur(undefined, {
      MS_FOURNISSEUR: "openrouter", MS_MODELE_STANDARD: "a/b", MS_MODELE_FORT: "c/d", MS_MODELE_RELECTURE: "e/f",
      MS_MODELE_VISION: "0", MS_MODELE_CONTEXTE: "200000",
    });
    expect(c).toMatchObject({ id: "openrouter", standard: "a/b", fort: "c/d", parRoute: { relecture: "e/f" }, declare: { vision: false, contexte: 200000 } });
    expect(lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "openai", MS_MODELE_VISION: "1" }).declare).toEqual({ vision: true });
  });
  test("projet.json prime sur l'environnement ; jamais de clé dedans", () => {
    const d = projet({ claude: "fournisseur", fournisseur: { id: "groq", standard: "x", fort: "y" } });
    expect(lireConfigFournisseur(d, { MS_FOURNISSEUR: "openai", MS_MODELE_STANDARD: "z" })).toMatchObject({ id: "groq", standard: "x", fort: "y" });
    for (const f of [{ id: "openai", cle: "sk-123" }, { id: "openai", apiKey: "x" }, { id: "openai", standard: `sk-proj-${"a".repeat(80)}` }]) {
      expect(() => lireConfigFournisseur(projet({ claude: "fournisseur", fournisseur: f }), {})).toThrow(/clé|projet\.json/i);
    }
  });
  test("refus clairs : fournisseur absent ou inconnu, adresse imposée, adresse locale", () => {
    expect(() => lireConfigFournisseur(undefined, {})).toThrow(/MS_FOURNISSEUR/);
    expect(() => lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "inconnu" })).toThrow(/inconnu/);
    expect(() => lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "openai", MS_FOURNISSEUR_URL: "https://evil.test/v1" })).toThrow(/adresse/i);
    expect(() => lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "compatible" })).toThrow(/MS_FOURNISSEUR_URL/);
    expect(() => lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "compatible", MS_FOURNISSEUR_URL: "http://serveur.test/v1" })).toThrow(/https/);
    expect(() => lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "ollama", MS_FOURNISSEUR_URL: "https://evil.test/v1" })).toThrow(/local/i);
    expect(lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "ollama", MS_FOURNISSEUR_URL: "http://192.168.1.50:11434/v1" }).url).toBe("http://192.168.1.50:11434/v1");
    expect(lireConfigFournisseur(undefined, { MS_FOURNISSEUR: "compatible", MS_FOURNISSEUR_URL: "https://mon.serveur.test/v1" }).url).toBe("https://mon.serveur.test/v1");
  });
});

describe("appels", () => {
  test("niveau standard puis fort : modèles du catalogue, réponse et coût notés au vrai fournisseur", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "openai" }, { cle: "k", fetch: faux([rep('{"fond":"#fff"}')], vus), attente: 0 });
    const r = await c.appeler("charte", CHARTE);
    expect(vus[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(corps(vus[0]).model).toBe("gpt-6.2-sol");
    expect(corps(vus[0]).response_format).toEqual({ type: "json_object" });
    expect(corps(vus[0]).max_completion_tokens).toBe(5500);
    expect(r).toMatchObject({ texte: '{"fond":"#fff"}', modele: "modele-renvoye", fournisseur: "OpenAI (clé personnelle)", coutConnu: true });
    expect(ligneDeCout("charte", "x", r)).toMatchObject({ fournisseur: "OpenAI (clé personnelle)", modele: "modele-renvoye" });
    await c.appeler("libre", LIBRE, { modele: "fort" });
    expect(corps(vus[1]).model).toBe("gpt-6.3-astra");
    expect(corps(vus[1])).not.toHaveProperty("response_format"); // la scène libre rend du code, pas un objet JSON
  });
  test("réglages de l'utilisateur : niveaux, modèle par route", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "openai", standard: "std", fort: "frt", parRoute: { charte: "special" } }, { cle: "k", fetch: faux([rep("{}")], vus) });
    await c.appeler("charte", CHARTE);
    await c.appeler("retouche", RETOUCHE);
    expect(corps(vus[0]).model).toBe("special");
    expect(corps(vus[1]).model).toBe("std");
  });
  test("fournisseur sans modèle par défaut : demande de le choisir", async () => {
    const c = claudeFournisseur({ id: "openrouter" }, { cle: "k", fetch: faux([rep("{}")]) });
    await expect(c.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "modele-absent" });
    await expect(c.appeler("charte", CHARTE)).rejects.toThrow(/MS_MODELE_STANDARD/);
  });
  test("pas de clé : erreur définitive qui nomme les variables", async () => {
    const c = claudeFournisseur({ id: "openai" }, { cle: undefined, fetch: faux([rep("{}")]) });
    const e = await c.appeler("charte", CHARTE).catch((x): any => x);
    expect(e).toMatchObject({ definitive: true, code: "cle-absente" });
    expect(e.message).toContain("MS_CLE_OPENAI");
    expect(e.message).toContain("OPENAI_API_KEY");
  });
  test("local : pas de clé, coût 0 noté comme connu", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "ollama", standard: "llama", declare: { contexte: 65536 } }, { fetch: faux([rep("{}")], vus) });
    const r = await c.appeler("charte", CHARTE);
    expect(vus[0].url).toBe("http://localhost:11434/v1/chat/completions");
    expect(r).toMatchObject({ cout: 0, coutConnu: true, fournisseur: "Ollama (local)" });
  });
  test("Ollama au contexte par défaut : refus avant l'appel, avec OLLAMA_CONTEXT_LENGTH", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "ollama", standard: "llama" }, { fetch: faux([rep("{}")], vus) });
    const e = await c.appeler("storyboard", {} as never).catch((x): any => x);
    expect(e).toMatchObject({ definitive: true, code: "capacite" });
    expect(e.message).toContain("OLLAMA_CONTEXT_LENGTH");
    expect(vus.length).toBe(0);
  });
  test("coût inconnu : coutConnu false sur la ligne", async () => {
    const c = claudeFournisseur({ id: "openrouter", standard: "x/y" }, { cle: "k", fetch: faux([rep("{}")]), modelesOpenRouter: async () => [] });
    const r = await c.appeler("charte", CHARTE);
    expect(r).toMatchObject({ cout: 0, coutConnu: false, fournisseur: "OpenRouter (clé personnelle)" });
    expect(ligneDeCout("charte", "x", r).coutConnu).toBe(false);
  });
  test("compatible : l'adresse liée, jamais une autre", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "compatible", url: "https://mon.serveur.test/v1", standard: "m" }, { cle: "k", fetch: faux([rep("{}")], vus) });
    await c.appeler("charte", CHARTE);
    expect(vus[0].url).toBe("https://mon.serveur.test/v1/chat/completions");
  });
  test("Anthropic par la branche fournisseur : API Messages, MS_CLE_ANTHROPIC, niveaux", async () => {
    const vus: Vu[] = [];
    const msg = () => new Response(JSON.stringify({ model: "claude-sonnet-5-5", content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
    const c = claudeFournisseur({ id: "anthropic" }, { cle: "sk-test", fetch: faux([msg], vus) });
    const r = await c.appeler("charte", CHARTE);
    expect(vus[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(corps(vus[0]).model).toBe("claude-sonnet-5-5");
    expect(r.fournisseur).toBe("API Anthropic (clé personnelle)");
  });
});

describe("capacités avant l'appel", () => {
  const IMAGES = { images: [{ format: "16:9", part: 0.6, chemin: "x.png" }], intention: "i" } as never;
  test("sans vision : la relecture est à sauter, la fiche refusée, aucun appel", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "groq" }, { cle: "k", fetch: faux([rep("{}")], vus), images: () => [] });
    expect(await c.capacites!("relecture")).toMatchObject({ statut: "sauter", modele: "openai/gpt-oss-20b" });
    expect(await c.capacites!("fiche")).toMatchObject({ statut: "refus" });
    await expect(c.appeler("relecture", IMAGES)).rejects.toMatchObject({ definitive: true, code: "capacite" });
    expect(vus.length).toBe(0);
  });
  test("vision déclarée par l'utilisateur", async () => {
    const c = claudeFournisseur({ id: "groq", declare: { vision: true } }, { cle: "k", fetch: faux([rep("{}")]), images: () => [] });
    expect((await c.capacites!("relecture")).statut).toBe("ok");
  });
  test("images jointes en data URL quand le modèle voit", async () => {
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "openai" }, { cle: "k", fetch: faux([rep("{}")], vus), images: () => [{ type: "image/png", base64: "AAA=" }] });
    await c.appeler("relecture", IMAGES);
    expect(corps(vus[0]).messages[0].content[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAA=" } });
  });
  test("profil OpenRouter lu une fois par processus", async () => {
    reinitialiserProfilsOpenRouter();
    let lectures = 0;
    const modelesOpenRouter = async () => { lectures++; return [{ id: "a/texte", context_length: 128000, architecture: { input_modalities: ["text"] }, top_provider: { max_completion_tokens: 8000 }, supported_parameters: ["response_format"] }]; };
    const vus: Vu[] = [];
    const c = claudeFournisseur({ id: "openrouter", standard: "a/texte" }, { cle: "k", fetch: faux([rep("{}")], vus), modelesOpenRouter });
    expect(await c.capacites!("relecture")).toMatchObject({ statut: "sauter" });
    await c.appeler("charte", CHARTE);
    await c.appeler("charte", CHARTE);
    expect(lectures).toBe(1);
    expect(corps(vus[0]).response_format).toEqual({ type: "json_object" });
    const c2 = claudeFournisseur({ id: "openrouter", standard: "a/texte" }, { cle: "k", fetch: faux([rep("{}")]), modelesOpenRouter });
    await c2.capacites!("relecture");
    expect(lectures).toBe(1);
  });
  test("/models illisible : profil inconnu, on tente", async () => {
    reinitialiserProfilsOpenRouter();
    const c = claudeFournisseur({ id: "openrouter", standard: "a/b" }, { cle: "k", fetch: faux([rep("{}")]), modelesOpenRouter: async () => { throw new Error("réseau"); } });
    expect((await c.capacites!("relecture")).statut).toBe("ok");
  });
});

describe("relecture sautée dans la boucle des scènes libres", () => {
  const da = DA;
  const bon = `\`\`\`json
{ "titre": "Chaque chantier à sa place" }
\`\`\`
\`\`\`tsx
import { Fond, MotsMontants, useZone, titre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const z = useZone();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: z.left, top: z.top }}><MotsMontants texte={props.titre} debut={0.3} style={{ ...titre }} /></div></Fond>;
}
\`\`\``;
  const mise = () => {
    const dossier = tmp();
    writeFileSync(join(dossier, "etude.json"), JSON.stringify({ texteSource: "Atelier de menuiserie à Tours.", titre: "Atelier", description: "", url: "https://atelier.fr" }));
    const f = film.parse({ da, scenes: [{ type: "libre", duree: 5, intention: "Un tableau kanban des chantiers de l'atelier" }, { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois.", cta: "Visitez" }] });
    return { dossier, f };
  };
  test("le modèle ne voit pas : pas de relecture, une ligne au journal, la scène est acceptée", async () => {
    const { dossier, f } = mise();
    let relectures = 0;
    const journal: string[] = [];
    const t: Outils = {
      appel: () => ({ texte: bon, cout: 0 }),
      apercu: async () => ({ images: [{ format: "16:9", part: 0.6, chemin: "/x.png" }], defauts: [], erreurs: [] }),
      relecture: async () => { relectures++; return { ok: true, defauts: [], cout: 0 }; },
      relectureSautee: async () => "gpt-oss",
    };
    const r = await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: (m) => journal.push(m) });
    expect(r.reussi).toBe(true);
    expect(relectures).toBe(0);
    expect(journal.filter((m) => m.includes("relecture visuelle sautée : le modèle gpt-oss ne lit pas les images ; le contrôle de mise en page reste")).length).toBe(1);
    expect(r.aRelire).toBeUndefined();
  });
  test("le modèle voit : relecture normale", async () => {
    const { dossier, f } = mise();
    let relectures = 0;
    const t: Outils = {
      appel: () => ({ texte: bon, cout: 0 }),
      apercu: async () => ({ images: [], defauts: [], erreurs: [] }),
      relecture: async () => { relectures++; return { ok: true, defauts: [], cout: 0 }; },
      relectureSautee: async () => null,
    };
    await ecrireSceneLibre(dossier, f, 0, { outils: t, journal: () => {} });
    expect(relectures).toBe(1);
  });
});

describe("réglages et coûts", () => {
  test("etatClaude : fournisseur prêt si clé présente, ou local ; fournisseur et modèles renvoyés", () => {
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai" }, false)).toMatchObject({ pret: false, branche: "fournisseur", fournisseur: "openai" });
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai", OPENAI_API_KEY: "k" }, false)).toEqual({
      pret: true, branche: "fournisseur", fournisseur: "openai", modeles: { standard: "gpt-6.2-sol", fort: "gpt-6.3-astra" },
    });
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "ollama", MS_MODELE_STANDARD: "llama" }, false)).toMatchObject({ pret: true, modeles: { standard: "llama", fort: "llama" } });
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "compatible", MS_CLE_COMPATIBLE: "k" }, false).pret).toBe(false); // adresse manquante
    expect(etatClaude({ MS_CLAUDE: "fournisseur" }, false)).toMatchObject({ pret: false, branche: "fournisseur" });
    expect(etatClaude({ MS_CLAUDE: "cle", MS_CLE_ANTHROPIC: "k" }, false)).toEqual({ pret: true, branche: "cle" });
  });
  test("coutsDesFilms : un coût inconnu n'est pas compté comme 0 sans le dire", () => {
    const racine = tmp();
    mkdirSync(join(racine, "demo"));
    mkdirSync(join(racine, "autre"));
    writeFileSync(join(racine, "demo", "couts.json"), JSON.stringify({ postes: [
      { date: "2026-12-08T10:00:00Z", quoi: "a", poste: "claude", fournisseur: "OpenRouter (clé personnelle)", cout: 0, coutConnu: false, devise: "USD" },
      { date: "2026-12-08T10:00:00Z", quoi: "b", poste: "claude", fournisseur: "OpenAI (clé personnelle)", cout: 0.02, devise: "USD" },
    ] }));
    writeFileSync(join(racine, "autre", "couts.json"), JSON.stringify({ postes: [{ date: "2026-12-08T10:00:00Z", quoi: "b", poste: "claude", fournisseur: "OpenAI (clé personnelle)", cout: 0.02, devise: "USD" }] }));
    const c = coutsDesFilms(racine);
    const demo = c.films.find((f) => f.film === "demo")!;
    expect(demo.total).toEqual({ USD: 0.02 });
    expect(demo.coutInconnu).toBe(true);
    expect(c.films.find((f) => f.film === "autre")).not.toHaveProperty("coutInconnu");
    expect(c.mois[0].coutInconnu).toBe(true);
  });
});

afterEach(() => reinitialiserProfilsOpenRouter());

describe("ms modeles", () => {
  test("liste : catalogue, clé trouvée sans la montrer, modèles par niveau", async () => {
    const { listerModeles } = await import("../src/claude/modeles-cli");
    const texte = listerModeles({ MS_FOURNISSEUR: "openai", OPENAI_API_KEY: "sk-secret-123", MS_CLE_GROQ: "g" }).join("\n");
    expect(texte).toContain("* openai");
    expect(texte).toContain("clé trouvée (OPENAI_API_KEY)");
    expect(texte).toContain("clé trouvée (MS_CLE_GROQ)");
    expect(texte).toContain("gpt-6.3-astra");
    expect(texte).toContain("local, sans clé");
    expect(texte).not.toContain("sk-secret-123");
    for (const id of ["anthropic", "openrouter", "compatible", "lmstudio"]) expect(texte).toContain(id);
  });
  test("tester : un appel minuscule, coût affiché ; erreur lisible sinon", async () => {
    const { testerConnexion } = await import("../src/claude/modeles-cli");
    const sortie: string[] = [];
    const vus: Vu[] = [];
    const env = { MS_FOURNISSEUR: "openai", OPENAI_API_KEY: "k" };
    expect(await testerConnexion(env, undefined, { fetch: faux([rep("ok", { prompt_tokens: 12, completion_tokens: 1 })], vus) }, (m) => sortie.push(m))).toBe(0);
    expect(corps(vus[0]).messages[0].content).toContain("ok");
    expect(sortie[0]).toMatch(/OpenAI.*modele-renvoye.*coût \d/);
    sortie.length = 0;
    const e401 = () => new Response(JSON.stringify({ error: { message: "Incorrect API key" } }), { status: 401 });
    expect(await testerConnexion(env, undefined, { fetch: faux([e401]) }, (m) => sortie.push(m))).toBe(1);
    expect(sortie[0]).toMatch(/échec.*refusée/);
    sortie.length = 0;
    expect(await testerConnexion({ MS_FOURNISSEUR: "openai" }, undefined, { fetch: faux([rep("ok")]) }, (m) => sortie.push(m))).toBe(1);
    expect(sortie[0]).toContain("MS_CLE_OPENAI");
    sortie.length = 0;
    await testerConnexion({ MS_FOURNISSEUR: "openrouter", MS_MODELE_STANDARD: "a/b", MS_CLE_OPENROUTER: "k" }, undefined, { fetch: faux([rep("ok")]) }, (m) => sortie.push(m));
    expect(sortie[0]).toContain("inconnu");
  });
});

describe("modèle nommé, test de connexion, avertissement des scènes libres (ajouts du 23/12)", () => {
  const rep = (texte = "ok") => Response.json({ model: "m", choices: [{ message: { content: texte }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 2 } });
  test("le test de connexion laisse 1 000 jetons de sortie et demande un raisonnement au plus bas (Ollama, OpenAI, Groq)", async () => {
    const { testerFournisseur, JETONS_TEST } = await import("../src/claude/fournisseur-commun");
    expect(JETONS_TEST).toBe(1000);
    for (const [id, champ] of [["ollama", "max_tokens"], ["openai", "max_completion_tokens"], ["groq", "max_completion_tokens"]] as const) {
      let corps: Record<string, unknown> = {};
      await testerFournisseur({ id, standard: "m" }, { cle: "k".repeat(20), fetch: (async (_u: string, i: RequestInit) => { corps = JSON.parse(String(i.body)); return rep(); }) as unknown as typeof fetch });
      expect(corps.reasoning_effort).toBe("low");
      expect(Number(corps[champ])).toBeGreaterThanOrEqual(1000);
    }
    // un fournisseur qui n'en parle pas : rien
    let corps: Record<string, unknown> = {};
    await testerFournisseur({ id: "mistral", standard: "m" }, { cle: "k".repeat(20), fetch: (async (_u: string, i: RequestInit) => { corps = JSON.parse(String(i.body)); return rep(); }) as unknown as typeof fetch });
    expect("reasoning_effort" in corps).toBe(false);
  });
  test("un modèle qui refuse reasoning_effort : même appel sans, une seule fois", async () => {
    const { testerFournisseur } = await import("../src/claude/fournisseur-commun");
    const vus: Record<string, unknown>[] = [];
    const r = await testerFournisseur({ id: "openai", standard: "gpt-sans-raisonnement" }, { cle: "k".repeat(20), fetch: (async (_u: string, i: RequestInit) => {
      const c = JSON.parse(String(i.body)); vus.push(c);
      return "reasoning_effort" in c ? Response.json({ error: { message: "Unrecognized request argument: reasoning_effort is not supported with this model" } }, { status: 400 }) : rep("ok");
    }) as unknown as typeof fetch });
    expect(r.texte).toBe("ok");
    expect(vus.length).toBe(2);
    expect("reasoning_effort" in vus[1]).toBe(false);
  });
  test("designation : Claude seulement quand c'est Claude ; sinon le modèle réel et son fournisseur", async () => {
    const { quiRepond, appelA, parQui } = await import("../src/claude/designation");
    const ollama = claudeFournisseur({ id: "ollama", standard: "gemma4:e4b-it-qat" }, {});
    expect(await quiRepond(ollama, "storyboard")).toBe("le modèle gemma4:e4b-it-qat (Ollama)");
    expect(appelA("le modèle gemma4:e4b-it-qat (Ollama)")).toBe("au modèle gemma4:e4b-it-qat (Ollama)");
    expect(parQui("le modèle X (Ollama)")).toBe("par le modèle X (Ollama)");
    expect(await quiRepond(claudeFournisseur({ id: "anthropic" }, {}), "storyboard")).toBe("Claude");
    expect(appelA("Claude")).toBe("à Claude");
    expect(await quiRepond(claudeFournisseur({ id: "compatible", url: "https://x.example/v1" }, {}), "storyboard")).toBe("le modèle"); // aucun modèle choisi
    expect(await quiRepond({ branche: "cli-client", appeler: async () => { throw new Error("x"); } }, "storyboard")).toBe("Claude");
    expect(await quiRepond({ branche: "fournisseur", appeler: async () => { throw new Error("x"); } }, "storyboard")).toBe("le modèle");
  });
  test("journal du storyboard et de la retouche : le modèle réel, plus « Claude »", async () => {
    const lignes: string[] = [];
    const log = console.log; console.log = (...a: unknown[]) => { lignes.push(a.join(" ")); };
    try {
      const { genererStoryboard } = await import("../src/storyboard/generer");
      const dossier = mkdtempSync(join(tmpdir(), "ms-qui-"));
      writeFileSync(join(dossier, "etude.json"), JSON.stringify({ url: "", titre: "Atelier", langue: "fr", palette: { fond: "#fff", texte: "#111", accent: "#f50" }, police: "Figtree", policeSource: "repli", logo: null, captures: null, images: [], sections: [], citations: [] }));
      const claude = claudeFournisseur({ id: "ollama", standard: "gemma4:e4b-it-qat" }, { fetch: (async () => rep("pas du JSON")) as unknown as typeof fetch });
      await genererStoryboard(dossier, "un brief", claude).catch(() => {});
    } finally { console.log = log; }
    const l = lignes.find((x) => x.startsWith("storyboard : essai 1/3"))!;
    expect(l).toContain("appel au modèle gemma4:e4b-it-qat (Ollama)");
    expect(lignes.join("\n")).not.toContain("appel à Claude");
  });
  test("scène libre : avertissement pour un modèle local ou à capacité code inconnue, aucun pour un modèle fort connu ; jamais un refus", async () => {
    const { avertissementCode } = await import("../src/claude/capacites");
    expect(avertissementCode("ollama", {})).toBe("local");
    expect(avertissementCode("ollama", { code: true })).toBeNull();
    expect(avertissementCode("compatible", {})).toBe("inconnu");
    expect(avertissementCode("openai", { code: true })).toBeNull();
    const { profilDe, fournisseurDe } = await import("../src/claude/fournisseurs");
    expect(profilDe(fournisseurDe("openai")!, "gpt-6.3-astra").code).toBe(true); // fort du catalogue : connu
    expect(profilDe(fournisseurDe("ollama")!, "gemma4").code).toBeUndefined(); // local : inconnu
    const local = claudeFournisseur({ id: "ollama", standard: "gemma4", declare: { contexte: 100_000 } }, {});
    const c = await local.capacites!("libre");
    expect(c.statut).toBe("ok");
    expect(c.statut === "ok" && c.avertissement).toContain("petits modèles locaux réussissent rarement les scènes libres");
    expect((await claudeFournisseur({ id: "ollama", standard: "gemma4", declare: { code: true, contexte: 100_000 } }, {}).capacites!("libre"))).toEqual({ statut: "ok", maxJetons: 16000 });
    // en ligne : le fort du catalogue est connu, rien à dire
    expect(await claudeFournisseur({ id: "openai" }, {}).capacites!("libre")).toEqual({ statut: "ok", maxJetons: 16000 });
    // les routes sans code n'avertissent pas
    expect(await local.capacites!("storyboard")).toEqual({ statut: "ok", maxJetons: 8000 });
  });
  test("la boucle des scènes libres écrit l'avertissement au journal avant le premier essai, et nomme le modèle", async () => {
    const { boucleSceneLibre } = await import("../src/libre/boucle");
    const journal: string[] = [];
    const film = { format: "16:9", scenes: [{ type: "libre", duree: 5, intention: "Une intention assez longue pour passer", props: {} }] } as never;
    await boucleSceneLibre(film, 0, {
      outils: { appel: async () => { throw new Error("stop"); }, apercu: async () => { throw new Error("jamais"); }, qui: async () => "le modèle gemma4 (Ollama)", avertissement: async () => "un petit modèle" },
      contexte: { etude: {} as never, brief: "" }, ecrireCode: () => {}, noter: () => {}, dossier: "x", journal: (m) => journal.push(m),
    }).catch(() => {});
    expect(journal[0]).toContain("avertissement : un petit modèle");
    expect(journal.find((l) => l.includes("essai 1/4"))).toContain("écriture par le modèle gemma4 (Ollama)");
    expect(journal.join("\n")).not.toContain("par Claude");
  });
});

describe("avertissement et traduction du journal (23/12)", () => {
  test("etatClaude : avertissementLibre pour un modèle local, rien pour un fournisseur en ligne au modèle fort connu", () => {
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "ollama", MS_MODELE_STANDARD: "gemma4" }, false)).toMatchObject({ pret: true, avertissementLibre: "local" });
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "ollama", MS_MODELE_STANDARD: "gemma4", MS_MODELE_CODE: "1" }, false).avertissementLibre).toBeUndefined();
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openai", OPENAI_API_KEY: "k" }, false).avertissementLibre).toBeUndefined();
    expect(etatClaude({ MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "openrouter", OPENROUTER_API_KEY: "k", MS_MODELE_STANDARD: "x/y" }, false).avertissementLibre).toBe("inconnu");
  });
  test("ligne de retouche traduite avec le modèle nommé", async () => {
    const { traduireLigneJournal } = await import("../src/i18n/moteur");
    expect(traduireLigneJournal("retouche de la scène 2 : essai 1/3, appel au modèle gemma4 (Ollama)…", "en")).toBe("editing scene 2: attempt 1/3, asking the model gemma4 (Ollama)…");
    expect(traduireLigneJournal("retouche de la scène 2 : essai 1/3, appel à Claude…", "en")).toBe("editing scene 2: attempt 1/3, asking Claude…");
  });
  test("plus aucun « appel à Claude » ni « écriture par Claude » figé dans le code du moteur", async () => {
    const { Glob } = await import("bun");
    const trouves: string[] = [];
    for (const f of new Glob("src/**/*.{ts,tsx}").scanSync({ cwd: join(import.meta.dir, "..") })) {
      if (f.startsWith("src/prompts") || f.startsWith("src/i18n") || f === "src/claude/pilote.ts") continue; // pilote : mode MCP, où c'est bien le Claude du client
      const t = await Bun.file(join(import.meta.dir, "..", f)).text();
      for (const [i, l] of t.split("\n").entries()) if (/["'`][^"'`]*(appel à Claude|écriture par Claude)/.test(l) && !/^\s*(\/\/|\*)/.test(l)) trouves.push(`${f}:${i + 1}`);
    }
    expect(trouves).toEqual([]);
  });
});
