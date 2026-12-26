// Fournisseurs (lot F1) : catalogue, profils, capacités par route, prix, garde des clés. Aucun appel réseau.
import { describe, expect, test } from "bun:test";
import { CATALOGUE, cleDe, fournisseurDe, modeleDuNiveau, origineAutorisee, profilDe, profilDepuisOpenRouter, variablesCle } from "../src/claude/fournisseurs";
import { verifierCapacites } from "../src/claude/capacites";
import { REGLES_ROUTES } from "../src/claude/routes";
import { coutFournisseur, DATE_PRIX_FOURNISSEURS } from "../src/claude/prix-fournisseurs";
import { contientCle } from "../src/claude/garde-cle";
import { ROUTES_CLAUDE } from "../src/prompts";
import { lireCoutsTexte } from "../src/couts-commun";
import { ligneDeCout } from "../src/claude";

describe("catalogue", () => {
  test("les 12 fournisseurs, adresses fixes", () => {
    expect(CATALOGUE.map((f) => f.id)).toEqual(["anthropic", "openai", "openrouter", "groq", "mistral", "gemini", "deepseek", "together", "fireworks", "ollama", "lmstudio", "compatible"]);
    const urls = Object.fromEntries(CATALOGUE.map((f) => [f.id, f.urlBase]));
    expect(urls).toMatchObject({
      anthropic: "https://api.anthropic.com/v1/messages", openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api/v1",
      groq: "https://api.groq.com/openai/v1", mistral: "https://api.mistral.ai/v1", gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
      deepseek: "https://api.deepseek.com", together: "https://api.together.xyz/v1", fireworks: "https://api.fireworks.ai/inference/v1",
      ollama: "http://localhost:11434/v1", lmstudio: "http://localhost:1234/v1",
    });
    expect(fournisseurDe("compatible")?.urlBase).toBeUndefined();
  });
  test("protocole, local et navigateur", () => {
    expect(fournisseurDe("anthropic")?.protocole).toBe("anthropic");
    expect(CATALOGUE.filter((f) => f.id !== "anthropic").every((f) => f.protocole === "openai")).toBe(true);
    expect(CATALOGUE.filter((f) => f.local).map((f) => f.id)).toEqual(["ollama", "lmstudio"]);
    expect(CATALOGUE.filter((f) => !f.navigateur).map((f) => f.id)).toEqual(["compatible"]);
    // un fournisseur local n'a pas de clé
    expect(variablesCle(fournisseurDe("ollama")!)).toEqual([]);
  });
  test("variables de clé : MS_CLE_<ID> puis la variable usuelle, jamais ANTHROPIC_API_KEY", () => {
    expect(variablesCle(fournisseurDe("openai")!)).toEqual(["MS_CLE_OPENAI", "OPENAI_API_KEY"]);
    expect(variablesCle(fournisseurDe("gemini")!)).toEqual(["MS_CLE_GEMINI", "GEMINI_API_KEY"]);
    expect(variablesCle(fournisseurDe("anthropic")!)).toEqual(["MS_CLE_ANTHROPIC"]);
    expect(variablesCle(fournisseurDe("compatible")!)).toEqual(["MS_CLE_COMPATIBLE"]);
    for (const f of CATALOGUE) expect(variablesCle(f)).not.toContain("ANTHROPIC_API_KEY");
    expect(cleDe(fournisseurDe("groq")!, { GROQ_API_KEY: "g" })).toBe("g");
    expect(cleDe(fournisseurDe("groq")!, { GROQ_API_KEY: "g", MS_CLE_GROQ: "m" })).toBe("m");
    expect(cleDe(fournisseurDe("anthropic")!, { ANTHROPIC_API_KEY: "x" })).toBeUndefined();
  });
  test("modèles par niveau, profils connus", () => {
    const o = fournisseurDe("openai")!;
    expect(modeleDuNiveau(o, "fort")).toBe("gpt-6.3-astra");
    expect(modeleDuNiveau(o, "standard")).toBe("gpt-6.2-sol");
    expect(modeleDuNiveau(o, "fort", { fort: "autre" })).toBe("autre");
    expect(modeleDuNiveau(fournisseurDe("openrouter")!, "standard")).toBeUndefined();
    expect(modeleDuNiveau(fournisseurDe("anthropic")!, "fort")).toBe("claude-opus-5-5");
    expect(modeleDuNiveau(fournisseurDe("groq")!, "standard")).toBe("openai/gpt-oss-20b");
    expect(profilDe(o, "gpt-6.3-astra")).toMatchObject({ contexte: 1_050_000, sortieMax: 128_000, vision: true, json: "objet" });
    expect(profilDe(fournisseurDe("deepseek")!, "deepseek-v4-pro")).toMatchObject({ vision: false, json: "objet" });
    expect(profilDe(fournisseurDe("deepseek")!, "deepseek-flash").vision).toBe(true);
    expect(profilDe(fournisseurDe("groq")!, "openai/gpt-oss-120b")).toMatchObject({ contexte: 131_072, sortieMax: 65_536, vision: false });
    expect(profilDe(fournisseurDe("mistral")!, "mistral-large-4-0")).toMatchObject({ contexte: 256_000, vision: true });
    expect(profilDe(fournisseurDe("together")!, "zai-org/GLM-5.3").vision).toBe(false);
    // inconnu : champs absents ; déclaré par l'utilisateur : prioritaire
    expect(profilDe(fournisseurDe("openrouter")!, "x/y")).toEqual({});
    expect(profilDe(fournisseurDe("openrouter")!, "x/y", { vision: true, contexte: 32000 })).toEqual({ vision: true, contexte: 32000 });
    // Ollama : 4 096 par défaut sauf déclaré
    expect(profilDe(fournisseurDe("ollama")!, "llama").contexte).toBe(4096);
    expect(profilDe(fournisseurDe("ollama")!, "llama", { contexte: 32768 }).contexte).toBe(32768);
  });
  test("profil lu depuis /models d'OpenRouter", () => {
    expect(profilDepuisOpenRouter({ id: "a/b", context_length: 200000, architecture: { input_modalities: ["text", "image"] },
      top_provider: { max_completion_tokens: 8000 }, supported_parameters: ["max_tokens", "response_format"] }))
      .toEqual({ contexte: 200000, sortieMax: 8000, vision: true, json: "objet" });
    expect(profilDepuisOpenRouter({ id: "a/c", architecture: { input_modalities: ["text"] }, supported_parameters: ["max_tokens"] }))
      .toEqual({ vision: false, json: "aucun" });
    expect(profilDepuisOpenRouter({ id: "a/d" })).toEqual({});
    // Prix par jeton, en USD ; « -1 » : variable (openrouter/auto), donc inconnu.
    expect(profilDepuisOpenRouter({ id: "a/e", pricing: { prompt: "0.000003", completion: "0.000015" } }).prix).toEqual({ entree: 3, sortie: 15 });
    expect(profilDepuisOpenRouter({ id: "a/f", pricing: { prompt: "-1", completion: "-1" } }).prix).toBeUndefined();
  });
  test("origine autorisée : celle du catalogue, la boucle locale pour le local, celle liée pour compatible", () => {
    const o = fournisseurDe("openai")!;
    expect(origineAutorisee(o, "https://api.openai.com/v1/chat/completions")).toBe(true);
    expect(origineAutorisee(o, "https://api.openai.com.evil.test/v1/chat/completions")).toBe(false);
    expect(origineAutorisee(o, "http://api.openai.com/v1/chat/completions")).toBe(false);
    expect(origineAutorisee(fournisseurDe("ollama")!, "http://127.0.0.1:11434/v1/chat/completions")).toBe(true);
    expect(origineAutorisee(fournisseurDe("ollama")!, "http://192.168.1.50:11434/v1/chat/completions")).toBe(true);
    expect(origineAutorisee(fournisseurDe("ollama")!, "https://evil.test/v1/chat/completions")).toBe(false);
    const c = fournisseurDe("compatible")!;
    expect(origineAutorisee(c, "https://mon.serveur.test/v1/chat/completions")).toBe(false); // rien de lié
    expect(origineAutorisee(c, "https://mon.serveur.test/v1/chat/completions", "https://mon.serveur.test/v1")).toBe(true);
    expect(origineAutorisee(c, "https://autre.test/v1/chat/completions", "https://mon.serveur.test/v1")).toBe(false);
  });
});

describe("besoins par route et capacités", () => {
  test("besoins déclarés", () => {
    expect(ROUTES_CLAUDE.filter((r) => REGLES_ROUTES[r].vision)).toEqual(["relecture", "fiche"]);
    expect(ROUTES_CLAUDE.filter((r) => REGLES_ROUTES[r].json).sort()).toEqual(["bibliotheque", "charte", "directions", "doublage", "fiche", "post", "relecture", "retouche", "storyboard"]);
    expect(ROUTES_CLAUDE.filter((r) => REGLES_ROUTES[r].code)).toEqual(["libre"]);
    expect(REGLES_ROUTES.libre.modeles).toEqual(["standard", "fort"]);
    expect(REGLES_ROUTES.charte.modeles).toEqual(["standard"]);
  });
  test("relecture sans vision : sauter ; fiche sans vision : refus définitif nommant modèle et route", () => {
    expect(verifierCapacites("relecture", { vision: false }, "gpt-oss")).toMatchObject({ statut: "sauter", modele: "gpt-oss" });
    const r = verifierCapacites("fiche", { vision: false }, "gpt-oss");
    expect(r.statut).toBe("refus");
    if (r.statut === "refus") {
      expect(r.erreur.definitive).toBe(true);
      expect(r.erreur.code).toBe("capacite");
      expect(r.erreur.message).toMatch(/gpt-oss/);
      expect(r.erreur.message).toMatch(/fiche/);
      expect(r.erreur.message).toMatch(/image/);
    }
  });
  test("profil inconnu : on tente", () => {
    // Profil inconnu : on tente ; la route libre (code) ajoute seulement un avertissement, jamais un refus.
    for (const route of ROUTES_CLAUDE) expect(verifierCapacites(route, {}, "m")).toMatchObject({ statut: "ok", maxJetons: REGLES_ROUTES[route].maxJetons });
    expect(verifierCapacites("storyboard", {}, "m")).toEqual({ statut: "ok", maxJetons: 8000 });
  });
  test("contexte trop court : refus avec la taille nécessaire ; Ollama cite OLLAMA_CONTEXT_LENGTH", () => {
    const besoin = REGLES_ROUTES.storyboard.maxEntree + REGLES_ROUTES.storyboard.maxJetons;
    const r = verifierCapacites("storyboard", { contexte: 4096 }, "llama3", "ollama");
    expect(r.statut).toBe("refus");
    if (r.statut === "refus") {
      expect(r.erreur.message).toContain(String(besoin));
      expect(r.erreur.message).toContain("llama3");
      expect(r.erreur.message).toContain("OLLAMA_CONTEXT_LENGTH");
    }
    const autre = verifierCapacites("storyboard", { contexte: 4096 }, "m");
    if (autre.statut === "refus") expect(autre.erreur.message).not.toContain("OLLAMA_CONTEXT_LENGTH");
    expect(verifierCapacites("storyboard", { contexte: besoin }, "m").statut).toBe("ok");
  });
  test("sortie max sous le plafond : ramenée si elle vaut au moins la moitié, sinon refus", () => {
    expect(verifierCapacites("libre", { sortieMax: 8000, code: true }, "m")).toEqual({ statut: "ok", maxJetons: 8000 });
    expect(verifierCapacites("libre", { sortieMax: 7999 }, "m").statut).toBe("refus");
    expect(verifierCapacites("libre", { sortieMax: 100_000, code: true }, "m")).toEqual({ statut: "ok", maxJetons: 16000 });
  });
});

describe("prix et coût inconnu", () => {
  test("table datée et sourcée", () => {
    expect(DATE_PRIX_FOURNISSEURS).toBe("2026-12-22");
    expect(coutFournisseur("openai", "gpt-6.3-astra", { entree: 1_000_000, sortie: 1_000_000 })).toEqual({ cout: 48, connu: true });
    expect(coutFournisseur("groq", "openai/gpt-oss-20b", { entree: 1_000_000, sortie: 0 }).cout).toBeCloseTo(0.17, 10);
    expect(coutFournisseur("deepseek", "deepseek-v4-pro", { entree: 0, sortie: 1_000_000 }).cout).toBeCloseTo(3.96, 10);
    expect(coutFournisseur("together", "zai-org/GLM-5.3-Flash", { entree: 1_000_000, sortie: 1_000_000 }).cout).toBeCloseTo(0.65, 10);
  });
  test("coût renvoyé par l'API d'abord, puis table, 0 pour le local, sinon inconnu", () => {
    expect(coutFournisseur("openrouter", "x/y", { entree: 10, sortie: 10 }, 0.0123)).toEqual({ cout: 0.0123, connu: true });
    expect(coutFournisseur("openai", "gpt-6.3-astra", { entree: 1_000_000, sortie: 0 }, 1)).toEqual({ cout: 1, connu: true });
    expect(coutFournisseur("ollama", "llama", { entree: 10, sortie: 10 })).toEqual({ cout: 0, connu: true });
    expect(coutFournisseur("openrouter", "x/y", { entree: 10, sortie: 10 })).toEqual({ cout: 0, connu: false });
    expect(coutFournisseur("openai", "modele-inconnu", { entree: 10, sortie: 10 })).toEqual({ cout: 0, connu: false });
  });
  test("lecture de cache : prix de lecture s'il existe, sinon prix d'entrée", () => {
    const c = coutFournisseur("openai", "gpt-6.2-sol", { entree: 0, sortie: 0, cacheLecture: 1_000_000 });
    expect(c.connu).toBe(true);
    expect(c.cout).toBeGreaterThan(0);
  });
  test("couts.json : coutConnu facultatif, ligne de coût inconnu", () => {
    const l = ligneDeCout("charte", "x", { texte: "", modele: "m", jetons: { entree: 1, sortie: 1 }, cout: 0, coutConnu: false, fournisseur: "OpenRouter (clé personnelle)" });
    expect(l.coutConnu).toBe(false);
    expect(ligneDeCout("charte", "x", { texte: "", modele: "m", jetons: { entree: 1, sortie: 1 }, cout: 0.1, fournisseur: "f" })).not.toHaveProperty("coutConnu");
    const c = lireCoutsTexte(JSON.stringify({ postes: [{ ...l, date: "2026-12-22" }] }));
    expect(c.postes[0].coutConnu).toBe(false);
  });
});

describe("garde des clés étendue", () => {
  const alea = (n: number, alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") => Array.from({ length: n }, (_, i) => alphabet[(i * 7 + 3) % alphabet.length]).join("");
  test("détecte les clés des fournisseurs", () => {
    expect(contientCle(`ma clé sk-proj-${alea(120)}_-x`)).toBe(true);
    expect(contientCle(`sk-${alea(48)}`)).toBe(true);
    expect(contientCle(`sk-or-v1-${alea(64, "abcdef0123456789")}`)).toBe(true);
    expect(contientCle(`gsk_${alea(52)}`)).toBe(true);
    expect(contientCle(`AIza${alea(35)}`)).toBe(true);
    expect(contientCle(`key=AIza${alea(35)}&x=1`)).toBe(true);
    expect(contientCle(`sk-ant-api03-${alea(95)}`)).toBe(true);
    expect(contientCle(`sk-pro\u200bj-${alea(120)}`)).toBe(true); // invisible retiré
  });
  test("pas de faux positif sur du texte normal ni sur les mentions courtes", () => {
    for (const t of [
      "ajoute ta clé sk-proj-... dans les réglages", "format sk-or-v1-xxxx", "gsk_ est le préfixe de Groq", "les clés Google commencent par AIza",
      "task-implementation-of-the-new-storyboard-engine-for-all-scenes", "disk-cache-invalidation-after-rendering-completes-ok",
      "sk-learn", "AIzaSyShort", "OPENAI_API_KEY", "https://api.openai.com/v1", "sk-" + "a".repeat(20), "x".repeat(300),
      "The AIza prefix", "gsk_courte123",
    ]) expect(contientCle(t)).toBe(false);
    // une longue image en base64 ne déclenche pas
    expect(contientCle(Buffer.from(alea(4000)).toString("base64"))).toBe(false);
  });
  test("une clé factice de chaque forme du catalogue est reconnue", () => {
    const exemples: Record<string, string> = {
      openai: `sk-proj-${alea(100)}`, openrouter: `sk-or-v1-${alea(64, "abcdef0123456789")}`, groq: `gsk_${alea(52)}`, gemini: `AIza${alea(35)}`,
    };
    for (const [id, cle] of Object.entries(exemples)) {
      const f = fournisseurDe(id)!;
      expect(f.formeCle?.test(cle)).toBe(true);
      expect(contientCle(cle)).toBe(true);
    }
  });
});
