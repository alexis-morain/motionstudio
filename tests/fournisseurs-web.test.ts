// Studio web (lot F3) : coffre par fournisseur lié à son origine, fournisseurs appelables d'une page, réglage gardé,
// liste des modèles. Aucun appel réel.
import { describe, expect, test } from "bun:test";
import { baseMemoire, coffreCle, coffreFournisseur, formatCleFournisseur } from "../src/web/cle-anthropic";
import { fournisseursAppSeulement, fournisseursWeb, lireReglageWeb, modelesDuFournisseur, origineDe, urlDe } from "../src/web/fournisseurs-web";
import { fournisseurDe } from "../src/claude/fournisseurs";
import { fr } from "../ui/src/i18n/fr";
import { en } from "../ui/src/i18n/en";

const CLE_ANT = "sk-ant-api03-" + "x".repeat(95);
const CLE_OAI = "sk-proj-" + "y".repeat(60);

describe("coffre par fournisseur", () => {
  test("une entrée chiffrée par fournisseur ; aucune clé en clair sur le disque", async () => {
    const b = baseMemoire();
    await coffreFournisseur(b, "openai").enregistrer(CLE_OAI, { session: false, origine: "https://api.openai.com" });
    await coffreFournisseur(b, "groq").enregistrer("gsk_" + "g".repeat(48), { session: false, origine: "https://api.groq.com" });
    expect([...b.valeurs().keys()].sort()).toEqual(["aes:groq", "aes:openai", "chiffre:groq", "chiffre:openai"]);
    expect(Buffer.from(JSON.stringify([...b.valeurs().values()].map((v) => (v as { donnees?: ArrayBuffer }).donnees ? Array.from(new Uint8Array((v as { donnees: ArrayBuffer }).donnees)) : null))).toString()).not.toContain(CLE_OAI);
    expect(await coffreFournisseur(b, "openai").lire("https://api.openai.com")).toBe(CLE_OAI);
    expect(await coffreFournisseur(b, "mistral").lire("https://api.mistral.ai")).toBeNull();
  });
  test("une clé liée à son origine : refusée vers une autre, rendue pour la bonne", async () => {
    const b = baseMemoire();
    const c = coffreFournisseur(b, "openai");
    await c.enregistrer(CLE_OAI, { session: false, origine: "https://api.openai.com" });
    expect(await c.lire("https://evil.example")).toBeNull();
    expect(await c.lire("https://api.openai.com")).toBe(CLE_OAI);
    expect(await c.origine()).toBe("https://api.openai.com");
    const s = coffreFournisseur(baseMemoire(), "openai");
    await s.enregistrer(CLE_OAI, { session: true, origine: "https://api.openai.com" });
    expect(await s.lire("https://evil.example")).toBeNull();
    expect(await s.lire("https://api.openai.com")).toBe(CLE_OAI);
    expect(await s.etat()).toBe("session");
  });
  test("oublier ne touche que ce fournisseur", async () => {
    const b = baseMemoire();
    await coffreFournisseur(b, "openai").enregistrer(CLE_OAI, { session: false, origine: "o" });
    await coffreCle(b).enregistrer(CLE_ANT, { session: false });
    await coffreFournisseur(b, "openai").oublier();
    expect(await coffreFournisseur(b, "openai").etat()).toBe("aucune");
    expect(await coffreCle(b).lire()).toBe(CLE_ANT);
  });
  test("migration : une clé Anthropic enregistrée avant (entrées « chiffre » et « aes », sans origine) reste lisible", async () => {
    // Ancienne forme, écrite à la main comme le faisait le lot W7.
    const b = baseMemoire();
    const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    await b.ecrire("aes", aes);
    await b.ecrire("chiffre", { iv, donnees: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(CLE_ANT)) });
    const c = coffreFournisseur(b, "anthropic");
    expect(await c.etat()).toBe("gardee");
    expect(await c.lire("https://api.anthropic.com")).toBe(CLE_ANT);
    expect(await c.lire()).toBe(CLE_ANT);
  });
  test("formes : Anthropic exige sk-ant-, les autres une ligne sans espace", () => {
    expect(() => formatCleFournisseur("anthropic", CLE_OAI)).toThrow(/sk-ant-/);
    expect(formatCleFournisseur("openai", `  ${CLE_OAI}\n`)).toBe(CLE_OAI);
    expect(() => formatCleFournisseur("openai", "deux mots")).toThrow(/invalide/);
    expect(() => formatCleFournisseur("openai", "court")).toThrow(/invalide/);
  });
});

describe("fournisseurs appelables d'une page", () => {
  test("le catalogue sans « compatible » ; celui-ci est renvoyé vers l'app", () => {
    const ids = fournisseursWeb().map((f) => f.id);
    expect(ids).toContain("anthropic");
    expect(ids).toContain("ollama");
    expect(ids).not.toContain("compatible");
    expect(ids).not.toContain("chatgpt");
    expect(fournisseursAppSeulement().map((f) => f.id)).toEqual(["compatible"]);
  });
  test("réglage relu : fournisseur inconnu ou non appelable → Anthropic ; adresse seulement pour un serveur local", () => {
    expect(lireReglageWeb(null)).toEqual({ id: "anthropic" });
    expect(lireReglageWeb({ id: "compatible", url: "https://x.example/v1" })).toEqual({ id: "anthropic" });
    expect(lireReglageWeb({ id: "openai", url: "https://evil.example/v1", standard: "gpt-x", fort: "a b" })).toEqual({ id: "openai", standard: "gpt-x" });
    expect(lireReglageWeb({ id: "ollama", url: "http://192.168.1.5:11434/v1/" })).toEqual({ id: "ollama", url: "http://192.168.1.5:11434/v1" });
    expect(lireReglageWeb({ id: "ollama", url: "https://evil.example/v1" })).toEqual({ id: "ollama" });
  });
  test("origine liée à la clé : celle du catalogue, ou du serveur local choisi", () => {
    const o = fournisseurDe("openai")!;
    expect(origineDe(o, { id: "openai" })).toBe("https://api.openai.com");
    const l = fournisseurDe("ollama")!;
    expect(origineDe(l, { id: "ollama" })).toBe("http://localhost:11434");
    expect(urlDe(l, { id: "ollama", url: "http://127.0.0.1:1234/v1" })).toBe("http://127.0.0.1:1234/v1");
  });
  test("liste des modèles : triée, avec la clé en en-tête, vide sans réponse ou hors origine", async () => {
    const vus: { url: string; auth?: string }[] = [];
    const f = (async (url: string, init?: RequestInit) => { vus.push({ url, auth: (init?.headers as Record<string, string>)?.authorization }); return Response.json({ data: [{ id: "b" }, { id: "models/a" }, { id: "b" }] }); }) as unknown as typeof fetch;
    expect(await modelesDuFournisseur(fournisseurDe("openai")!, { id: "openai" }, "CLE", f)).toEqual(["a", "b"]);
    expect(vus[0]).toEqual({ url: "https://api.openai.com/v1/models", auth: "Bearer CLE" });
    expect(await modelesDuFournisseur(fournisseurDe("ollama")!, { id: "ollama" }, null, f)).toEqual(["a", "b"]);
    expect(await modelesDuFournisseur(fournisseurDe("openai")!, { id: "openai" }, "C", (async () => new Response("", { status: 500 })) as unknown as typeof fetch)).toEqual([]);
    expect(await modelesDuFournisseur(fournisseurDe("openai")!, { id: "openai" }, "C", (async () => { throw new Error("réseau"); }) as unknown as typeof fetch)).toEqual([]);
    expect(await modelesDuFournisseur(fournisseurDe("anthropic")!, { id: "anthropic" }, "C", f)).toEqual([]);
  });
});

describe("textes FR et EN des réglages", () => {
  test("mêmes clés des deux côtés, et le studio local dit « modèle », plus « Claude »", () => {
    const cles = (o: object): string[] => Object.keys(o).sort();
    expect(cles(en.claudeWeb)).toEqual(cles(fr.claudeWeb));
    expect(cles(en.reglages)).toEqual(cles(fr.reglages));
    expect(fr.nouveau.sansClaude.texte).toMatch(/Aucun modèle/);
    expect(en.nouveau.sansClaude.texte).toMatch(/No model/);
  });
});
