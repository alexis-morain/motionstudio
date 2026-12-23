// Plafond de dépense du modèle d'IA par film : réglage, estimation avant l'appel, cumul des seuls appels payés, appels
// simultanés. Aucun réseau : fetch simulé partout.
import { describe, expect, test } from "bun:test";
import { creerClaudeCle } from "../src/claude/cle-commun";
import { claudeCle } from "../src/claude/cle";
import { claudeFournisseur } from "../src/claude/fournisseur-commun";
import { avecPlafond, depenseModele, lirePlafond, oublierAppels, type SourcePlafond } from "../src/claude/plafond";
import { coutDe } from "../src/claude/prix";
import { REGLES_ROUTES } from "../src/claude/routes";
import type { Claude } from "../src/claude/types";
import { ajouterPoste, lireCoutsTexte, type Couts, type LigneCout } from "../src/couts-commun";

const CHARTE = { titre: "Atelier", brief: "Un atelier de menuiserie à Tours." };
let n = 0;
const film = () => `film-test-${++n}`;

// Un Claude payé à l'appel, au prix donné : `estime` avant, `reel` après.
function paye(estime: number | null, reel = estime ?? 0) {
  const c = { appels: 0, attente: null as Promise<void> | null, erreur: null as Error | null };
  const claude: Claude = {
    branche: "cle",
    prevoir: async () => ({ modele: "modele-test", cout: () => estime }),
    async appeler() {
      c.appels++;
      await c.attente;
      if (c.erreur) throw c.erreur;
      return { texte: "ok", modele: "modele-test", jetons: { entree: 1, sortie: 1 }, cout: reel, fournisseur: "Test" };
    },
  };
  return { c, claude };
}
function source(plafond: number, couts: Couts = { postes: [] }, nom = film()) {
  const etat = { plafond, couts, journal: [] as string[] };
  const s: SourcePlafond = { film: nom, lire: () => ({ plafond: etat.plafond, couts: etat.couts }), journal: (m) => { etat.journal.push(m); }, noter: (l) => { etat.couts = ajouterPoste(etat.couts, l); } };
  return { etat, s };
}
const ligne = (cout: number, plus: Partial<LigneCout> = {}): LigneCout => ({ date: "2026-12-23", quoi: "x", poste: "claude", fournisseur: "Test", cout, devise: "USD", ...plus });

describe("réglage", () => {
  test("projet, puis environnement, puis 2 ; 0 : sans plafond", () => {
    expect(lirePlafond({ plafondModele: 5 }, "3")).toBe(5);
    expect(lirePlafond({ plafondModele: 0 }, "3")).toBe(0);
    expect(lirePlafond({}, "3.5")).toBe(3.5);
    expect(lirePlafond({}, "0")).toBe(0);
    expect(lirePlafond({}, undefined)).toBe(2);
    expect(lirePlafond(null, "")).toBe(2);
  });
  test("valeur invalide ou négative : erreur claire, définitive", () => {
    for (const v of [-1, "2", null, true]) expect(() => lirePlafond({ plafondModele: v }, "3")).toThrow("invalide dans projet.json");
    for (const v of ["-1", "deux", "1,5", "Infinity"]) expect(() => lirePlafond({}, v)).toThrow("invalide dans MS_PLAFOND_FILM");
  });
});

describe("cumul", () => {
  test("seules les lignes payées à l'appel comptent ; un ancien couts.json reste lisible", () => {
    const c = { postes: [ligne(1), ligne(0.5, { appelPaye: "a" }), ligne(0.2, { poste: "musique" }), ligne(0.25, { appelPaye: "b" })] };
    expect(lireCoutsTexte(JSON.stringify(c)).postes).toHaveLength(4);
    expect(depenseModele(c)).toBe(0.75);
  });
});

describe("enveloppe", () => {
  test("sans prevoir (abonnement, local, service) : le même objet", () => {
    const c: Claude = { branche: "local", appeler: async () => { throw new Error("jamais"); } };
    expect(avecPlafond(c, source(2).s)).toBe(c);
  });
  test("branche, capacites et designation gardées", () => {
    const capacites = async () => ({ statut: "ok" as const, maxJetons: 1 });
    const designation = async () => "m (T)";
    const c = avecPlafond({ ...paye(1).claude, branche: "fournisseur", capacites, designation }, source(2).s);
    expect([c.branche, c.capacites, c.designation]).toEqual(["fournisseur", capacites, designation]);
  });
  test("refus avant l'appel, définitif, avec dépensé, estimé, plafond et le moyen de le relever", async () => {
    const { c, claude } = paye(0.31);
    const { etat, s } = source(2, { postes: [ligne(1.87, { appelPaye: "a" })] });
    const e = await avecPlafond(claude, s).appeler("charte", CHARTE).catch((x) => x);
    expect([e.code, e.definitive, c.appels]).toEqual(["plafond-film", true, 0]);
    for (const t of ["1,87 $", "0,31 $", "2,00 $", "plafondModele"]) expect(e.message).toContain(t);
    etat.plafond = 2.18; // relevé en cours de route : relu à chaque appel, et pile au plafond passe
    await avecPlafond(claude, s).appeler("charte", CHARTE);
    etat.plafond = 0;
    await avecPlafond(claude, s).appeler("charte", CHARTE);
    expect(c.appels).toBe(2);
  });
  test("un appel pas encore noté compte, une seule fois une fois noté", async () => {
    const { claude } = paye(0.6, 0.5);
    const { etat, s } = source(1.6);
    const p = avecPlafond(claude, s);
    const r1 = await p.appeler("charte", CHARTE);
    const r2 = await p.appeler("charte", CHARTE); // 0,5 + 0,6
    await expect(p.appeler("charte", CHARTE).then(() => "passe")).resolves.toBe("passe"); // 1,0 + 0,6
    await expect(p.appeler("charte", CHARTE)).rejects.toThrow("1,50 $");
    for (const r of [r1, r2]) etat.couts = ajouterPoste(etat.couts, ligne(r.cout, { appelPaye: r.appelPaye }));
    await expect(p.appeler("charte", CHARTE)).rejects.toThrow("1,50 $");
  });
  test("appels simultanés, même par deux enveloppes du même film : ils ne passent pas le plafond ensemble", async () => {
    const { c, claude } = paye(0.9);
    let finir!: () => void;
    c.attente = new Promise((ok) => { finir = ok; });
    const nom = film();
    const [a, b] = [avecPlafond(claude, source(2, undefined, nom).s), avecPlafond(claude, source(2, undefined, nom).s)];
    const tous = Promise.allSettled([a.appeler("charte", CHARTE), b.appeler("charte", CHARTE), a.appeler("charte", CHARTE)]);
    await Bun.sleep(5);
    finir();
    expect((await tous).map((x) => x.status).sort()).toEqual(["fulfilled", "fulfilled", "rejected"]);
    expect(c.appels).toBe(2);
  });
  test("un appel échoué rend sa réservation", async () => {
    const { c, claude } = paye(1.5);
    const p = avecPlafond(claude, source(2).s);
    c.erreur = new Error("réseau");
    await expect(p.appeler("charte", CHARTE)).rejects.toThrow("réseau");
    c.erreur = null;
    expect((await p.appeler("charte", CHARTE)).texte).toBe("ok");
  });
  test("doublage : l'appel noté dans la copie ne compte plus dans l'original", async () => {
    const { claude } = paye(1.5);
    const p = avecPlafond(claude, source(2).s);
    const r = await p.appeler("charte", CHARTE);
    await expect(p.appeler("charte", CHARTE)).rejects.toThrow("plafond");
    oublierAppels([{ appelPaye: r.appelPaye }]);
    expect((await p.appeler("charte", CHARTE)).texte).toBe("ok");
  });
  test("prix inconnu : l'appel passe, un seul avertissement par film", async () => {
    const { c, claude } = paye(null);
    const { etat, s } = source(2);
    await avecPlafond(claude, s).appeler("charte", CHARTE);
    await avecPlafond(claude, s).appeler("charte", CHARTE);
    expect(c.appels).toBe(2);
    expect(etat.journal).toHaveLength(1);
    expect(etat.journal[0]).toContain("prix de modele-test inconnu");
  });
});

describe("branches", () => {
  const messages = (modele: string) => (async () => Response.json({ model: modele, content: [{ type: "text", text: "ok" }], usage: { input_tokens: 10, output_tokens: 10 } })) as unknown as typeof fetch;
  const chat = (corps: object) => (async () => Response.json(corps)) as unknown as typeof fetch;

  test("clé Anthropic : entrée au prix d'écriture du cache, sortie maximale de la route", async () => {
    for (const c of [creerClaudeCle({ cle: "k" }), claudeCle({ cle: "k" }), claudeFournisseur({ id: "anthropic" }, { cle: "k" })]) {
      const p = await c.prevoir!("charte");
      expect(p.cout(1000)).toBe(coutDe(p.modele, { entree: 0, cacheEcriture: 1000, sortie: REGLES_ROUTES.charte.maxJetons }));
    }
  });
  test("fournisseur en ligne : la marge de réflexion d'OpenAI est comptée ; local : pas de plafond", async () => {
    const p = await claudeFournisseur({ id: "openai", standard: "gpt-6.2-sol" }, { cle: "k" }).prevoir!("charte");
    expect(p.cout(1000)).toBeCloseTo((1000 * 2 + (1500 + 4000) * 10) / 1e6, 10);
    expect((await claudeFournisseur({ id: "openai", standard: "inconnu-9" }, { cle: "k" }).prevoir!("charte")).cout(1000)).toBeNull();
    for (const id of ["ollama", "lmstudio"]) expect(claudeFournisseur({ id, standard: "m" }).prevoir).toBeUndefined();
  });
  test("modèle Anthropic sans prix : la réponse payée est gardée, coût dit inconnu", async () => {
    const c = claudeFournisseur({ id: "anthropic", standard: "claude-inconnu-9" }, { cle: "k", fetch: messages("claude-inconnu-9") });
    expect((await c.prevoir!("charte")).cout(10)).toBeNull();
    const r = await c.appeler("charte", CHARTE);
    expect([r.texte, r.cout, r.coutConnu]).toEqual(["ok", 0, false]);
  });
  test("réponse vide mais facturée : sa ligne est notée et compte", async () => {
    const c = claudeFournisseur({ id: "openai", standard: "gpt-6.2-sol" }, { cle: "k", fetch: chat({ choices: [{ message: { content: "" }, finish_reason: "length" }], usage: { prompt_tokens: 0, completion_tokens: 5500 } }) });
    const { etat, s } = source(2);
    await expect(avecPlafond(c, s).appeler("charte", CHARTE)).rejects.toThrow("vide");
    expect(depenseModele(etat.couts)).toBeCloseTo(0.055, 10);
  });
});
