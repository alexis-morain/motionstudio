// Service Cloudflare (lot 0.2) : grand livre des crédits, connexion par lien, mandataire Anthropic avec prompts côté
// serveur, plafonds. D1 simulé sur bun:sqlite, Anthropic simulé par fetch ; aucun appel réel.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { crediter, depenseMois, ouvrirCompte, rembourser, reserver, sommeMouvements, sqlCrediter, terminer } from "../service/src/grand-livre";
import { IP_INCONNUE } from "../service/src/connexion";
import { CREDITS_PAR_ROUTE, type Env } from "../service/src/config";
import { construirePrompt } from "../src/prompts";
import { claudeWorker } from "../src/claude/worker";

setDefaultTimeout(60_000); // ffmpeg et SQLite peuvent dépasser 5 s sur une machine chargée

const CHARTE = { titre: "Menuiserie Dubois", brief: "artisan à Tours" };

describe("grand livre", () => {
  test("ajout à la main idempotent ; le solde égale toujours la somme des mouvements", async () => {
    const db = d1Simule();
    expect((await crediter(db, "a@b.fr", 10, "ajout-1")).solde).toBe(10);
    expect(await crediter(db, "a@b.fr", 10, "ajout-1")).toEqual({ solde: 10, ajoute: false });
    expect((await crediter(db, "a@b.fr", 5, "ajout-2")).solde).toBe(15);
    const c = (await ouvrirCompte(db, "a@b.fr"));
    expect(await sommeMouvements(db, c.id)).toBe(15);
    await expect(crediter(db, "a@b.fr", -3, "x")).rejects.toThrow(/positif/);
  });

  test("jamais de solde négatif : réservation refusée, rien n'est écrit", async () => {
    const db = d1Simule();
    await crediter(db, "a@b.fr", 2, "k");
    const c = await ouvrirCompte(db, "a@b.fr");
    expect(await reserver(db, c.id, "appel-1", "storyboard", 3)).toEqual({ etat: "insuffisant", solde: 2, credits: 3 });
    expect((await ouvrirCompte(db, "a@b.fr")).solde).toBe(2);
    expect(db.sqlite.query("SELECT COUNT(*) AS n FROM appels").get()).toEqual({ n: 0 });
    // Même un UPDATE direct ne passe pas sous zéro (contrainte de la base).
    expect(() => db.sqlite.query("UPDATE comptes SET solde = -1").run()).toThrow(/CHECK/);
  });

  test("pas de double débit : même clé, une seule réservation ; appel fait, rejoué sans refacturer", async () => {
    const db = d1Simule();
    await crediter(db, "a@b.fr", 10, "k");
    const c = await ouvrirCompte(db, "a@b.fr");
    expect(await reserver(db, c.id, "appel-1", "storyboard", 3)).toEqual({ etat: "reserve", solde: 7 });
    expect(await reserver(db, c.id, "appel-1", "storyboard", 3)).toEqual({ etat: "en_cours" });
    await terminer(db, c.id, "appel-1", { modele: "claude-sonnet-5-5", jetons: { entree: 10, sortie: 5 }, cout: 0.01, reponse: "ok" });
    const r = await reserver(db, c.id, "appel-1", "storyboard", 3);
    expect(r.etat).toBe("rejoue");
    expect((await ouvrirCompte(db, "a@b.fr")).solde).toBe(7);
    expect(await sommeMouvements(db, c.id)).toBe(7);
  });

  test("remboursement sur échec, une seule fois ; un appel fait n'est jamais remboursé", async () => {
    const db = d1Simule();
    await crediter(db, "a@b.fr", 10, "k");
    const c = await ouvrirCompte(db, "a@b.fr");
    await reserver(db, c.id, "x", "libre", 2);
    expect(await rembourser(db, c.id, "x", "panne")).toEqual({ rembourse: true, solde: 10 });
    expect(await rembourser(db, c.id, "x", "panne")).toEqual({ rembourse: false, solde: 10 });
    await reserver(db, c.id, "y", "libre", 2);
    await terminer(db, c.id, "y", { modele: "m", jetons: { entree: 1, sortie: 1 }, cout: 0, reponse: "" });
    expect(await rembourser(db, c.id, "y", "trop tard")).toEqual({ rembourse: false, solde: 8 });
    expect(await sommeMouvements(db, c.id)).toBe(8);
  });

  test("réservations concurrentes sur un petit solde : jamais plus que le solde", async () => {
    const db = d1Simule();
    await crediter(db, "a@b.fr", 5, "k");
    const c = await ouvrirCompte(db, "a@b.fr");
    const r = await Promise.all(Array.from({ length: 6 }, (_, i) => reserver(db, c.id, `appel-${i}`, "storyboard", 2)));
    expect(r.filter((x) => x.etat === "reserve")).toHaveLength(2);
    expect((await ouvrirCompte(db, "a@b.fr")).solde).toBe(1);
    expect(await sommeMouvements(db, c.id)).toBe(1);
  });
});

// Anthropic simulé : garde les requêtes reçues, répond selon `reponse`.
function fauxAnthropic(reponse: (corps: { model: string; max_tokens: number; messages: { content: { type: string; text?: string }[] }[] }) => Response) {
  const recues: { url: string; corps: Parameters<typeof reponse>[0]; cle: string }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body));
    recues.push({ url: String(url), corps, cle: (init.headers as Record<string, string>)["x-api-key"] });
    return reponse(corps);
  }) as unknown as typeof fetch;
  return { f, recues };
}
const ok = (usage = { input_tokens: 1000, output_tokens: 100 }) => (c: { model: string }) =>
  new Response(JSON.stringify({ model: c.model, content: [{ type: "text", text: '{"ok": true}' }], stop_reason: "end_turn", usage }));

async function preparer(o: { anthropic?: ReturnType<typeof fauxAnthropic>; env?: Partial<Env>; credits?: number } = {}) {
  const db = d1Simule();
  // Crédits offerts à l'ouverture (lot 1.3) coupés : ces tests tiennent le solde à la main (tests/service-forfaits.test.ts les vérifie).
  const env: Env = { DB: db, ENV: "local", ANTHROPIC_API_KEY: "sk-organisation", CREDITS_OFFERTS: "0", ...o.env };
  const anthropic = o.anthropic ?? fauxAnthropic(ok());
  const service = creerService(anthropic.f);
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env);
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, {
    method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) },
  });
  // Connexion par lien : le mail simulé est lu dans la table mails.
  await post("/v1/connexion", { email: "client@exemple.fr" });
  const mail = db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string };
  const jeton = /jeton=([0-9a-f]{64})/.exec(mail.corps)![1];
  const v = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  if (o.credits) await crediter(db, "client@exemple.fr", o.credits, "depart");
  // Le moteur, branche Worker, parle à ce service par son fetch.
  const moteur = claudeWorker({ url: "http://service", jeton: v.session, fetch: ((u: string, i: RequestInit) => service.fetch(new Request(u, i), env)) as unknown as typeof fetch });
  return { db, env, service, anthropic, post, appeler, session: v.session, jeton, moteur };
}

describe("connexion par lien", () => {
  test("lien à usage unique, session portée par l'app ; sans session, rien", async () => {
    const s = await preparer();
    expect((await s.post("/v1/connexion/verifier", { jeton: s.jeton })).status).toBe(401); // déjà servi
    const compte = await (await s.appeler("/v1/compte", { headers: { authorization: `Bearer ${s.session}` } })).json();
    expect(compte).toEqual({ email: "client@exemple.fr", solde: 0, depenseJour: 0, forfait: "decouverte" });
    expect((await s.appeler("/v1/compte")).status).toBe(401);
    expect((await s.post("/v1/connexion", { email: "pas-un-mail" })).status).toBe(400);
    // Aucun jeton en clair dans la base.
    expect(JSON.stringify(s.db.sqlite.query("SELECT * FROM sessions").all())).not.toContain(s.session);
  });
});

describe("mandataire Anthropic (route Claude)", () => {
  test("le prompt est construit par le service ; modèle, plafond de jetons et clé de l'organisation fixés ; crédits débités", async () => {
    const s = await preparer({ credits: 10 });
    const r = await s.moteur.appeler("charte", CHARTE);
    expect(r.texte).toBe('{"ok": true}');
    expect(r.credits).toEqual({ debites: CREDITS_PAR_ROUTE.charte, solde: 10 - CREDITS_PAR_ROUTE.charte });
    const recu = s.anthropic.recues[0];
    expect(recu.cle).toBe("sk-organisation");
    expect(recu.corps.model).toBe("claude-sonnet-5-5");
    expect(recu.corps.max_tokens).toBe(1500);
    expect(recu.corps.messages[0].content.at(-1)!.text).toBe(construirePrompt("charte", CHARTE, "jointes"));
    expect(r.cout).toBeCloseTo(1000 * 2e-6 + 100 * 10e-6, 12);
    const appel = s.db.sqlite.query("SELECT etat, cout_usd, jetons_entree FROM appels").get();
    expect(appel).toEqual({ etat: "fait", cout_usd: r.cout, jetons_entree: 1000 });
  });

  test("modèle hors de la route ou route inconnue : refus, rien n'est débité", async () => {
    const s = await preparer({ credits: 10 });
    await expect(s.moteur.appeler("charte", CHARTE, { modele: "fort" })).rejects.toMatchObject({ code: "modele" });
    const r = await s.post("/v1/claude/libre", { donnees: {}, modele: "claude-fable-5-1", idempotence: "abcdefgh12" }, s.session);
    expect(r.status).toBe(400);
    expect((await s.post("/v1/claude/brut", { donnees: { prompt: "x" }, idempotence: "abcdefgh12" }, s.session)).status).toBe(404);
    expect(s.anthropic.recues).toHaveLength(0);
    expect((await (await s.appeler("/v1/compte", { headers: { authorization: `Bearer ${s.session}` } })).json()).solde).toBe(10);
  });

  test("même clé d'idempotence envoyée deux fois : un seul appel à Anthropic, un seul débit", async () => {
    const s = await preparer({ credits: 10 });
    const corps = { donnees: CHARTE, idempotence: "cle-unique-1" };
    const a = await (await s.post("/v1/claude/charte", corps, s.session)).json();
    const b = await (await s.post("/v1/claude/charte", corps, s.session)).json();
    expect(b.rejoue).toBe(true);
    expect(b.texte).toBe(a.texte);
    expect(s.anthropic.recues).toHaveLength(1);
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 - CREDITS_PAR_ROUTE.charte });
  });

  test("crédits insuffisants : 402 clair, Anthropic pas appelé", async () => {
    const s = await preparer(); // solde 0
    await expect(s.moteur.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "credits", message: expect.stringContaining("Crédits insuffisants") });
    expect(s.anthropic.recues).toHaveLength(0);
  });

  test("Anthropic en panne : crédits remboursés, erreur passagère pour le moteur", async () => {
    const panne = fauxAnthropic(() => new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "boom" } }), { status: 500 }));
    const s = await preparer({ credits: 10, anthropic: panne });
    // Le service ne fait qu'un essai interne de plus par défaut ; ici l'API reste en panne.
    await expect(s.moteur.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: false, code: "anthropic", message: expect.stringContaining("Crédits rendus") });
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
    expect(s.db.sqlite.query("SELECT etat FROM appels").get()).toEqual({ etat: "echec" });
  }, 20000);

  test("plafond de l'organisation (20 $) : arrêt propre avant l'appel, message clair, aucun crédit débité", async () => {
    const s = await preparer({ credits: 10, env: { PLAFOND_ORGANISATION_USD: "20" } });
    // 19,99 $ déjà dépensés ce mois-ci par d'autres comptes.
    const autre = await ouvrirCompte(s.db, "autre@exemple.fr");
    s.db.sqlite.query("INSERT INTO appels (compte, cle, route, etat, credits, cout_usd, date) VALUES (?1, 'z', 'storyboard', 'fait', 3, 19.99, ?2)").run(autre.id, new Date().toISOString());
    expect(await depenseMois(s.db)).toBeCloseTo(19.99, 6);
    const e = await s.moteur.appeler("charte", CHARTE).catch((x) => x);
    expect(e).toMatchObject({ definitive: true, code: "plafond-organisation" });
    // Texte écrit par le client d'après le code (finitions web) : sans montant en dollars.
    expect(e.message).toContain("plafond de dépense Claude du mois");
    expect(e.message).not.toContain("$");
    expect(e.message).toContain("Aucun crédit n'a été débité");
    expect(s.anthropic.recues).toHaveLength(0);
    expect(s.db.sqlite.query("SELECT solde FROM comptes WHERE email = 'client@exemple.fr'").get()).toEqual({ solde: 10 });
  });

  test("plafond atteint côté Anthropic en cours de route : crédits rendus, même message clair", async () => {
    const plafond = fauxAnthropic(() => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits." } }), { status: 400 }));
    const s = await preparer({ credits: 10, anthropic: plafond });
    await expect(s.moteur.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "plafond-organisation", message: expect.stringContaining("Aucun crédit n'a été débité") });
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
  });

  test("plafond de dépense par compte et par jour", async () => {
    const s = await preparer({ credits: 50, env: { PLAFOND_JOUR_COMPTE_USD: "0.5" } });
    const c = await ouvrirCompte(s.db, "client@exemple.fr");
    s.db.sqlite.query("INSERT INTO appels (compte, cle, route, etat, credits, cout_usd, date) VALUES (?1, 'z', 'libre', 'fait', 2, 0.5, ?2)").run(c.id, new Date().toISOString());
    await expect(s.moteur.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: true, code: "plafond-jour" });
    expect(s.anthropic.recues).toHaveLength(0);
  });

  test("images jointes passées à Anthropic dans l'ordre, sans chemin du disque", async () => {
    const s = await preparer({ credits: 10 });
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const d = mkdtempSync(join((await import("node:os")).tmpdir(), "ms-svc-"));
    writeFileSync(join(d, "a.png"), Buffer.from([1]));
    writeFileSync(join(d, "b.png"), Buffer.from([2]));
    await s.moteur.appeler("relecture", { images: [{ format: "16:9", part: 0.2, chemin: join(d, "a.png") }, { format: "9:16", part: 0.6, chemin: join(d, "b.png") }], intention: "x" });
    const contenu = s.anthropic.recues[0].corps.messages[0].content as { type: string; text?: string; source?: { data: string } }[];
    expect(contenu.map((x) => x.type)).toEqual(["image", "image", "text"]);
    expect(contenu[1].source!.data).toBe(Buffer.from([2]).toString("base64"));
    expect(contenu[2].text).toContain("image 2 (9:16");
    expect(contenu[2].text).not.toContain(d);
  });
});

// Anthropic simulé qui attend un signal avant de répondre : les appels restent « en cours » en même temps.
function anthropicRetenu() {
  let liberer!: () => void;
  const signal = new Promise<void>((ok) => { liberer = ok; });
  const a = fauxAnthropic(ok());
  const f = (async (u: string, i: RequestInit) => { await signal; return a.f(u, i); }) as unknown as typeof fetch;
  return { f, recues: a.recues, liberer };
}

// Attend que chaque appel lancé soit en cours ou refusé : l'état contrôlé ne dépend pas de la vitesse de la machine.
async function tousDecides(s: Awaited<ReturnType<typeof preparer>>, appels: Promise<unknown>[]) {
  let refuses = 0;
  for (const a of appels) a.catch(() => { refuses++; });
  const enCours = () => (s.db.sqlite.query("SELECT COUNT(*) AS n FROM appels WHERE etat = 'en_cours'").get() as { n: number }).n;
  for (const fin = Date.now() + 20_000; enCours() + refuses < appels.length && Date.now() < fin;) await Bun.sleep(10);
}

describe("plafonds sous concurrence (retour du checker, point 1)", () => {
  test("N appels simultanés près du plafond mensuel : le plafond n'est jamais dépassé, même au coût maximal", async () => {
    const retenu = anthropicRetenu();
    const s = await preparer({ credits: 1000, anthropic: retenu, env: { PLAFOND_ORGANISATION_USD: "0.05" } });
    const appels = Array.from({ length: 6 }, () => s.moteur.appeler("charte", CHARTE));
    const reponses = Promise.allSettled(appels);
    await tousDecides(s, appels);
    // Chaque appel en cours compte au pire (entrée estimée + 1 500 jetons de sortie à 10 $/M) : 3 tiennent dans 0,05 $.
    const enCours = s.db.sqlite.query("SELECT COUNT(*) AS n, SUM(cout_reserve_usd) AS r FROM appels WHERE etat = 'en_cours'").get() as { n: number; r: number };
    expect(enCours.n).toBe(3);
    expect(enCours.r).toBeLessThanOrEqual(0.05);
    retenu.liberer();
    const r = await reponses;
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(3);
    expect(r.filter((x) => x.status === "rejected").map((x) => (x as PromiseRejectedResult).reason.code)).toEqual(["plafond-organisation", "plafond-organisation", "plafond-organisation"]);
    expect(await depenseMois(s.db)).toBeLessThanOrEqual(0.05);
    // Crédits débités pour les 3 appels faits seulement.
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 1000 - 3 * CREDITS_PAR_ROUTE.charte });
  });

  test("même chose pour le plafond par compte et par jour", async () => {
    const retenu = anthropicRetenu();
    const s = await preparer({ credits: 1000, anthropic: retenu, env: { PLAFOND_JOUR_COMPTE_USD: "0.035" } });
    const appels = Array.from({ length: 5 }, () => s.moteur.appeler("charte", CHARTE));
    const reponses = Promise.allSettled(appels);
    await tousDecides(s, appels);
    retenu.liberer();
    const r = await reponses;
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(2);
    expect(r.filter((x) => x.status === "rejected").every((x) => (x as PromiseRejectedResult).reason.code === "plafond-jour")).toBe(true);
  });
});

describe("appels bloqués « en cours » (point 2)", () => {
  test("au-delà de 10 minutes : remboursé au prochain appel du compte, clé d'idempotence libérée", async () => {
    const s = await preparer({ credits: 10 });
    const c = await ouvrirCompte(s.db, "client@exemple.fr");
    // Un Worker mort entre la réservation et la fin : l'appel reste en cours.
    await reserver(s.db, c.id, "cle-perdue-1", "storyboard", 3, { coutReserve: 0.1 });
    s.db.sqlite.query("UPDATE appels SET date = ?1").run(new Date(Date.now() - 11 * 60_000).toISOString());
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 7 });
    // Prochain appel du compte : réconciliation, puis la même clé repasse comme un appel neuf.
    const r = await s.moteur.appeler("charte", CHARTE, { idempotence: "cle-perdue-1" });
    expect(r.texte).toBe('{"ok": true}');
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 - CREDITS_PAR_ROUTE.charte });
    expect(await sommeMouvements(s.db, c.id)).toBe(10 - CREDITS_PAR_ROUTE.charte);
    const lignes = s.db.sqlite.query("SELECT cle, etat FROM appels ORDER BY date").all() as { cle: string; etat: string }[];
    expect(lignes.map((l) => l.etat)).toEqual(["echec", "fait"]);
    expect(lignes[0].cle).toStartWith("cle-perdue-1#expire-");
  });

  test("tâche planifiée : tous les comptes réconciliés ; un appel récent n'est pas touché", async () => {
    const s = await preparer({ credits: 10 });
    const c = await ouvrirCompte(s.db, "client@exemple.fr");
    await reserver(s.db, c.id, "vieux-appel", "libre", 2, { coutReserve: 0.3 });
    await reserver(s.db, c.id, "appel-recent", "libre", 2, { coutReserve: 0.3 });
    s.db.sqlite.query("UPDATE appels SET date = ?1 WHERE cle = 'vieux-appel'").run(new Date(Date.now() - 11 * 60_000).toISOString());
    await s.service.scheduled({} as ScheduledController, s.env);
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 8 });
    expect(s.db.sqlite.query("SELECT etat FROM appels WHERE cle = 'appel-recent'").get()).toEqual({ etat: "en_cours" });
    // L'appel expiré garde son coût au pire (Anthropic a pu le facturer), l'appel récent aussi tant qu'il est en cours.
    expect(await depenseMois(s.db)).toBeCloseTo(0.6, 9);
  });
});

describe("entrée plafonnée (point 3)", () => {
  test("prompt trop long pour la route : 413 clair avant tout appel, rien de débité", async () => {
    const s = await preparer({ credits: 10 });
    const e = await s.moteur.appeler("charte", { titre: "x", brief: "mot ".repeat(5000) }).catch((x) => x);
    expect(e).toMatchObject({ definitive: true, code: "trop-gros" });
    expect(e.message).toContain("jetons");
    expect(s.anthropic.recues).toHaveLength(0);
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
  });
  test("images en trop pour la route, ou image trop lourde : 413", async () => {
    const s = await preparer({ credits: 10 });
    const corps = (images: unknown[]) => ({ donnees: CHARTE, images, idempotence: "abcdefgh12" });
    const r1 = await s.post("/v1/claude/charte", corps([{ type: "image/png", base64: "AAAA" }]), s.session);
    expect(r1.status).toBe(413);
    const lourde = { type: "image/png", base64: "A".repeat(7_000_000) };
    const r2 = await s.post("/v1/claude/relecture", { ...corps([lourde]), donnees: { images: [{ format: "16:9", part: 0.5, chemin: "image-1" }], intention: "x" } }, s.session);
    expect(r2.status).toBe(413);
    expect((await r2.json()).erreur.code).toBe("trop-gros");
    expect(s.anthropic.recues).toHaveLength(0);
  });
});

describe("coût réel noté sur échec, solde courant au rejeu (points 5 et 7)", () => {
  test("réponse coupée (max_tokens) : client remboursé, coût réel compté dans la dépense du mois", async () => {
    const coupe = fauxAnthropic((c) => new Response(JSON.stringify({ model: c.model, content: [{ type: "text", text: '{"fond": "#' }], stop_reason: "max_tokens", usage: { input_tokens: 1000, output_tokens: 1500 } })));
    const s = await preparer({ credits: 10, anthropic: coupe });
    await expect(s.moteur.appeler("charte", CHARTE)).rejects.toMatchObject({ definitive: false, message: expect.stringContaining("coupée") });
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
    const attendu = 1000 * 2e-6 + 1500 * 10e-6;
    expect(s.db.sqlite.query("SELECT etat, cout_usd FROM appels").get()).toEqual({ etat: "echec", cout_usd: attendu });
    expect(await depenseMois(s.db)).toBeCloseTo(attendu, 12);
  });
  test("appel rejoué : le solde rendu est le solde courant", async () => {
    const s = await preparer({ credits: 10 });
    const corps = { donnees: CHARTE, idempotence: "cle-rejeu-1" };
    await s.post("/v1/claude/charte", corps, s.session);
    await crediter(s.db, "client@exemple.fr", 5, "ajout-apres");
    const b = await (await s.post("/v1/claude/charte", corps, s.session)).json();
    expect(b.rejoue).toBe(true);
    expect(b.credits.solde).toBe(15 - CREDITS_PAR_ROUTE.charte);
  });
});

describe("connexion : limites et nettoyage (point 4)", () => {
  test("3 liens par adresse et par quart d'heure, 10 par IP et par heure : ensuite 429", async () => {
    const s = await preparer();
    const demander = (email: string, ip = "203.0.113.7") => s.appeler("/v1/connexion", { method: "POST", body: JSON.stringify({ email }), headers: { "content-type": "application/json", "cf-connecting-ip": ip } });
    // preparer() a déjà demandé un lien pour client@exemple.fr (sans IP).
    expect((await demander("client@exemple.fr")).status).toBe(200);
    expect((await demander("client@exemple.fr")).status).toBe(200);
    const r = await demander("client@exemple.fr");
    expect(r.status).toBe(429);
    expect((await r.json()).erreur.code).toBe("trop-de-demandes");
    for (let i = 0; i < 8; i++) expect((await demander(`a${i}@exemple.fr`)).status).toBe(200);
    expect((await demander("z@exemple.fr")).status).toBe(429); // 11e demande de cette IP
    expect((await demander("z@exemple.fr", "198.51.100.1")).status).toBe(200);
  });
  test("tâche planifiée : liens et sessions expirés supprimés, session valide gardée", async () => {
    const s = await preparer();
    const passe = new Date(Date.now() - 2 * 3600_000).toISOString();
    s.db.sqlite.query("INSERT INTO liens (condense, email, expire, cree) VALUES ('vieux', 'v@exemple.fr', ?1, ?1)").run(passe);
    s.db.sqlite.query("INSERT INTO sessions (condense, compte, expire, cree) SELECT 'morte', compte, ?1, ?1 FROM sessions LIMIT 1").run(passe);
    await s.service.scheduled({} as ScheduledController, s.env);
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM liens WHERE condense = 'vieux'").get()).toEqual({ n: 0 });
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM sessions WHERE condense = 'morte'").get()).toEqual({ n: 0 });
    expect((await s.appeler("/v1/compte", { headers: { authorization: `Bearer ${s.session}` } })).status).toBe(200);
  });
});

describe("second retour du checker", () => {
  test("appel orphelin : son coût réservé au pire reste dans la dépense du mois (point 2)", async () => {
    const s = await preparer({ credits: 10 });
    const c = await ouvrirCompte(s.db, "client@exemple.fr");
    await reserver(s.db, c.id, "orphelin", "libre", 2, { coutReserve: 0.3 });
    s.db.sqlite.query("UPDATE appels SET date = ?1").run(new Date(Date.now() - 11 * 60_000).toISOString());
    await s.service.scheduled({} as ScheduledController, s.env);
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
    expect(s.db.sqlite.query("SELECT etat, cout_usd FROM appels").get()).toEqual({ etat: "echec", cout_usd: 0.3 });
    expect(await depenseMois(s.db)).toBeCloseTo(0.3, 9);
  });

  test("réponse arrivée après l'expiration : erreur claire, rien de débité, coût réel facturé gardé (point 1)", async () => {
    let liberer!: () => void;
    const attente = new Promise<void>((ok) => { liberer = ok; });
    const a = fauxAnthropic(ok({ input_tokens: 1000, output_tokens: 100 }));
    const lent = (async (u: string, i: RequestInit) => { await attente; return a.f(u, i); }) as unknown as typeof fetch;
    const s = await preparer({ credits: 10, anthropic: { f: lent, recues: a.recues } });
    const appel = s.moteur.appeler("charte", CHARTE, { idempotence: "appel-lent-1" });
    const reponse = appel.catch((e) => e);
    await tousDecides(s, [appel]);
    // Le Worker tarde : l'appel est expiré par la tâche planifiée pendant qu'Anthropic répond encore.
    s.db.sqlite.query("UPDATE appels SET date = ?1").run(new Date(Date.now() - 11 * 60_000).toISOString());
    await s.service.scheduled({} as ScheduledController, s.env);
    liberer();
    const e = await reponse;
    expect(e).toMatchObject({ definitive: false, code: "expire" });
    expect(e.message).toContain("Aucun crédit n'a été débité");
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
    const c = await ouvrirCompte(s.db, "client@exemple.fr");
    expect(await sommeMouvements(s.db, c.id)).toBe(10);
    const ligne = s.db.sqlite.query("SELECT etat, cout_usd, jetons_entree, erreur FROM appels").get() as { etat: string; cout_usd: number; jetons_entree: number; erreur: string };
    expect(ligne).toMatchObject({ etat: "echec", jetons_entree: 1000 });
    expect(ligne.cout_usd).toBeCloseTo(1000 * 2e-6 + 100 * 10e-6, 12);
    expect(ligne.erreur).toContain("après l'expiration");
    expect(await depenseMois(s.db)).toBeCloseTo(1000 * 2e-6 + 100 * 10e-6, 12);
  });

  test("demande de lien : comptage et insertion en une instruction, tenus sous concurrence (point 3)", async () => {
    const s = await preparer();
    const demandes = await Promise.all(Array.from({ length: 6 }, () =>
      s.appeler("/v1/connexion", { method: "POST", body: JSON.stringify({ email: "rafale@exemple.fr" }), headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.9" } })));
    expect(demandes.map((r) => r.status).sort()).toEqual([200, 200, 200, 429, 429, 429]);
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM liens WHERE email = 'rafale@exemple.fr'").get()).toEqual({ n: 3 });
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM mails WHERE a = 'rafale@exemple.fr'").get()).toEqual({ n: 3 });
  });

  test("sans en-tête cf-connecting-ip : un seul compteur de repli, limité comme une IP (point 3)", async () => {
    const s = await preparer(); // 1 demande sans IP déjà faite
    const sansIp = (email: string) => s.appeler("/v1/connexion", { method: "POST", body: JSON.stringify({ email }), headers: { "content-type": "application/json" } });
    for (let i = 0; i < 9; i++) expect((await sansIp(`r${i}@exemple.fr`)).status).toBe(200);
    expect((await sansIp("r9@exemple.fr")).status).toBe(429);
    expect(s.db.sqlite.query("SELECT DISTINCT ip FROM liens").all()).toEqual([{ ip: IP_INCONNUE }]);
  });

  test("admin.ts crediter : le SQL vient du grand livre, mêmes effets et même idempotence (point 4)", () => {
    const db = d1Simule();
    const sql = sqlCrediter("Admin@Exemple.fr", 7, "cle-admin-1", "essai d'admin", "id-1", "2026-12-08T00:00:00.000Z");
    db.sqlite.exec(sql);
    db.sqlite.exec(sql);
    expect(db.sqlite.query("SELECT email, solde FROM comptes").get()).toEqual({ email: "admin@exemple.fr", solde: 7 });
    expect(db.sqlite.query("SELECT cle, type, credits, motif FROM mouvements").all()).toEqual([{ cle: "cle-admin-1", type: "ajout", credits: 7, motif: "essai d'admin" }]);
    expect(() => sqlCrediter("x@exemple.fr", 0, "k", "m", "i", "d")).toThrow(/positif/);
  });
});
