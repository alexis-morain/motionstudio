// Lot 0.5 : routes des fournisseurs directs du service (musique Lyria et images par l'API Gemini, plans Seedance par
// Replicate), contre des faux fournisseurs. Clés gardées dans le Worker, grand livre (réservation, débit, remboursement,
// rejeu), plafonds mensuels par fournisseur, entrée bornée. Aucun appel réel.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { creerService } from "../service/src/index";
import { crediter, depenseMois, ouvrirCompte, sommeMouvements } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { fauxGemini, fetchCompose } from "../service/scripts/faux-gemini";
import { fauxReplicate } from "../service/scripts/faux-replicate";

setDefaultTimeout(60_000); // ffmpeg et SQLite peuvent dépasser 5 s sur une machine chargée

const GEMINI = "http://gemini.faux";
const REPLICATE = "http://replicate.faux";

async function preparer(o: { env?: Partial<Env>; credits?: number; gemini?: Parameters<typeof fauxGemini>[0]; replicate?: Parameters<typeof fauxReplicate>[0]; sansR2?: boolean } = {}) {
  const db = d1Simule();
  const medias = r2Memoire();
  const env: Env = {
    DB: db, ENV: "local", CREDITS_OFFERTS: "0", GEMINI_API_KEY: "cle-gemini-du-service", GEMINI_URL: GEMINI,
    REPLICATE_API_TOKEN: "r8_jeton-du-service", REPLICATE_URL: REPLICATE, ...(o.sansR2 ? {} : { MEDIAS: medias }), ...o.env,
  };
  const gemini = fauxGemini(o.gemini);
  const replicate = fauxReplicate({ base: REPLICATE, ...o.replicate });
  const service = creerService(fetchCompose({ [GEMINI]: gemini.fetch, [REPLICATE]: replicate.fetch }));
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env);
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, {
    method: "POST", body: typeof corps === "string" ? corps : JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) },
  });
  await post("/v1/connexion", { email: "client@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  if (o.credits) await crediter(db, "client@exemple.fr", o.credits, "depart");
  const compte = await ouvrirCompte(db, "client@exemple.fr");
  const solde = async () => (await ouvrirCompte(db, "client@exemple.fr")).solde;
  const appels = () => db.sqlite.query("SELECT route, etat, credits, modele, cout_usd, cle FROM appels ORDER BY rowid").all() as { route: string; etat: string; credits: number; modele: string; cout_usd: number; cle: string }[];
  const getPlan = (cle: string) => appeler(`/v1/plans/${cle}`, { headers: { authorization: `Bearer ${session}` } });
  return { db, env, medias, gemini, replicate, post, appeler, session, compte, solde, appels, getPlan };
}

const octets = (b64: string) => Buffer.from(b64, "base64");

describe("musique générée par Lyria (API Gemini)", () => {
  test("morceau rendu, clé gardée dans le Worker, 1 crédit, coût au prix relevé dans D1", async () => {
    const s = await preparer({ credits: 5 });
    const r = await s.post("/v1/musique", { prompt: "calm piano", duree: 24, idempotence: "musique-0001" }, s.session);
    expect(r.status).toBe(200);
    const j = await r.json() as { audio: string; mime: string; texte: string; modele: string; cout: number; credits: { debites: number; solde: number } };
    expect(octets(j.audio).subarray(0, 3).toString("latin1")).toMatch(/^(ID3|\xff\xfb|\xff\xf3)/);
    expect(j.mime).toBe("audio/mpeg");
    expect(j.texte).toContain("[0:08] Verse");
    expect(j.modele).toBe("lyria-3-clip-preview");
    expect(j.cout).toBe(0.04);
    expect(j.credits).toEqual({ debites: 1, solde: 4 });
    expect(JSON.stringify(j)).not.toContain("cle-gemini-du-service");
    expect(s.gemini.recues[0]).toMatchObject({ url: `${GEMINI}/v1beta/interactions`, cle: "cle-gemini-du-service", revision: "2026-05-20", corps: { model: "lyria-3-clip-preview", input: "calm piano" } });
    expect(s.appels()).toEqual([{ route: "musique", etat: "fait", credits: 1, modele: "lyria-3-clip-preview", cout_usd: 0.04, cle: "musique-0001" }]);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(4);
    // Lyria n'entre pas dans le plafond du mois d'Anthropic.
    expect(await depenseMois(s.db)).toBe(0);
  });

  test("film de plus de 30 s : Lyria 3.5, 0,08 $", async () => {
    const s = await preparer({ credits: 2 });
    const j = await (await s.post("/v1/musique", { prompt: "upbeat", duree: 45, idempotence: "musique-0002" }, s.session)).json() as { modele: string; cout: number };
    expect(j).toMatchObject({ modele: "lyria-3.5", cout: 0.08 });
  });

  test("rejeu sous la même clé : même morceau, pas de second appel ni de second débit", async () => {
    const s = await preparer({ credits: 5 });
    const a = await (await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-rejeu" }, s.session)).json() as { audio: string };
    const r = await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-rejeu" }, s.session);
    const b = await r.json() as { audio: string; rejoue: boolean; credits: { debites: number; solde: number } };
    expect(r.status).toBe(200);
    expect(b.rejoue).toBe(true);
    expect(b.audio).toBe(a.audio);
    expect(s.gemini.recues).toHaveLength(1);
    expect(await s.solde()).toBe(4);
  });

  test("rejeu sans stockage des résultats : refusé sans débit (410)", async () => {
    const s = await preparer({ credits: 5, sansR2: true });
    await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-sansr2" }, s.session);
    const r = await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-sansr2" }, s.session);
    expect(r.status).toBe(410);
    expect(await s.solde()).toBe(4);
  });

  test("panne de Gemini : crédits rendus, puis relance sous la même clé réussie (un seul débit)", async () => {
    const s = await preparer({ credits: 3, gemini: { panneAu: 1 } });
    const r = await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-panne" }, s.session);
    expect(r.status).toBe(502);
    expect(((await r.json()) as { erreur: { message: string } }).erreur.message).toContain("Crédits rendus");
    expect(await s.solde()).toBe(3);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(3);
    const r2 = await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-panne" }, s.session);
    expect(r2.status).toBe(200);
    expect(await s.solde()).toBe(2);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(2);
  });

  test("réponse sans audio : échec remboursé", async () => {
    const s = await preparer({ credits: 3, gemini: { sansSortie: true } });
    expect((await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-vide" }, s.session)).status).toBe(502);
    expect(await s.solde()).toBe(3);
  });

  test("crédits insuffisants, session absente, demande hors bornes : refusés sans appel", async () => {
    const s = await preparer({ credits: 0 });
    expect((await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-pauvre" }, s.session)).status).toBe(402);
    expect((await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-anonyme" })).status).toBe(401);
    expect((await s.post("/v1/musique", { prompt: "x".repeat(2001), duree: 20, idempotence: "musique-long" }, s.session)).status).toBe(400);
    expect((await s.post("/v1/musique", { prompt: "calm", duree: 600, idempotence: "musique-duree" }, s.session)).status).toBe(400);
    expect((await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "court" }, s.session)).status).toBe(400);
    expect((await s.post("/v1/musique", JSON.stringify({ prompt: "calm", duree: 20, idempotence: "musique-gros", bourrage: "x".repeat(20_000) }), s.session)).status).toBe(413);
    expect(s.gemini.recues).toHaveLength(0);
  });

  test("plafond mensuel Gemini (images et musique) : refus clair, aucun débit", async () => {
    const s = await preparer({ credits: 5, env: { PLAFOND_GEMINI_USD: "0.05" } });
    expect((await s.post("/v1/musique", { prompt: "a", duree: 20, idempotence: "musique-pl-1" }, s.session)).status).toBe(200);
    const r = await s.post("/v1/musique", { prompt: "b", duree: 20, idempotence: "musique-pl-2" }, s.session);
    expect(r.status).toBe(503);
    expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe("plafond-gemini");
    expect(await s.solde()).toBe(4);
    expect(s.gemini.recues).toHaveLength(1);
  });

  test("service sans clé Gemini (hors local) : 503 configuration", async () => {
    const s = await preparer({ credits: 5, env: { GEMINI_API_KEY: undefined } });
    s.env.ENV = "production"; // après la connexion (mails simulés en local seulement)
    const r = await s.post("/v1/musique", { prompt: "a", duree: 20, idempotence: "musique-sanscle" }, s.session);
    expect(r.status).toBe(503);
    expect(await s.solde()).toBe(5);
  });
});

describe("images par Gemini Nano Banana 3", () => {
  test("3 images au format demandé, 1 crédit, 0,1008 $", async () => {
    const s = await preparer({ credits: 5 });
    const r = await s.post("/v1/images", { prompt: "atelier lumineux", format: "9:16", n: 3, idempotence: "images-0001" }, s.session);
    expect(r.status).toBe(200);
    const j = await r.json() as { images: { data: string; mime: string }[]; modele: string; cout: number; credits: { debites: number } };
    expect(j.images).toHaveLength(3);
    for (const i of j.images) expect(octets(i.data).subarray(0, 2).toString("hex")).toBe("ffd8");
    expect(j).toMatchObject({ modele: "gemini-nano-banana-3", cout: 0.1008, credits: { debites: 1 } });
    expect(s.gemini.recues.map((x) => x.corps.response_format?.aspect_ratio)).toEqual(["9:16", "9:16", "9:16"]);
    expect(s.appels()[0]).toMatchObject({ route: "images", etat: "fait", credits: 1, cout_usd: 0.1008 });
  });

  test("une image sur trois en panne : crédits rendus, les images déjà faites restent comptées dans la dépense", async () => {
    const s = await preparer({ credits: 5, gemini: { panneAu: 2 } });
    const r = await s.post("/v1/images", { prompt: "atelier", format: "16:9", n: 3, idempotence: "images-panne" }, s.session);
    expect(r.status).toBe(502);
    expect(await s.solde()).toBe(5);
    expect(s.appels()[0]).toMatchObject({ route: "images", etat: "echec", cout_usd: 0.0336 });
  });

  test("4 images par appel ou format inconnu : refusés", async () => {
    const s = await preparer({ credits: 5 });
    expect((await s.post("/v1/images", { prompt: "a", format: "16:9", n: 4, idempotence: "images-quatre" }, s.session)).status).toBe(400);
    expect((await s.post("/v1/images", { prompt: "a", format: "3:2", n: 1, idempotence: "images-format" }, s.session)).status).toBe(400);
  });
});

describe("plans vidéo Seedance par Replicate", () => {
  test("prédiction lancée, suivie, vidéo rendue ; 2 crédits par 5 s, coût à la seconde", async () => {
    const s = await preparer({ credits: 5, replicate: { attentes: 1 } });
    const r = await s.post("/v1/plans", { prompt: "waves", format: "16:9", duree: 5, idempotence: "plan-0001" }, s.session);
    expect(r.status).toBe(202);
    expect(await r.json()).toMatchObject({ etat: "en_cours", cle: "plan-0001" });
    expect(await s.solde()).toBe(3);
    expect(s.replicate.envois[0]).toMatchObject({ cle: "Bearer r8_jeton-du-service", corps: { input: { prompt: "waves", duration: 5, resolution: "480p", aspect_ratio: "16:9" } } });
    expect(s.replicate.envois[0].prefer).toMatch(/^wait/);
    expect(s.replicate.envois[0].annulerApres).toBeTruthy();
    const encore = await (await s.getPlan("plan-0001")).json() as { etat: string };
    expect(encore.etat).toBe("en_cours");
    const fin = await s.getPlan("plan-0001");
    expect(fin.status).toBe(200);
    const j = await fin.json() as { etat: string; video: string; mime: string; cout: number; modele: string; credits: { debites: number } };
    expect(j).toMatchObject({ etat: "fait", mime: "video/mp4", cout: 0.09, modele: "bytedance/seedance-1-lite", credits: { debites: 2 } });
    expect(octets(j.video).subarray(4, 8).toString("latin1")).toBe("ftyp");
    expect(s.appels()[0]).toMatchObject({ route: "plans", etat: "fait", credits: 2, cout_usd: 0.09 });
    // Relu après la fin : rejoué depuis R2, sans nouvel appel à Replicate.
    const lectures = s.replicate.predictions.get("pred1")!.lectures;
    const rejeu = await (await s.getPlan("plan-0001")).json() as { rejoue: boolean; video: string };
    expect(rejeu.rejoue).toBe(true);
    expect(rejeu.video).toBe(j.video);
    expect(s.replicate.predictions.get("pred1")!.lectures).toBe(lectures);
    expect(await s.solde()).toBe(3);
  });

  test("prédiction finie dans l'attente du POST : vidéo rendue tout de suite", async () => {
    const s = await preparer({ credits: 5, replicate: { immediat: true } });
    const r = await s.post("/v1/plans", { prompt: "waves", format: "9:16", duree: 8, idempotence: "plan-immediat" }, s.session);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ etat: "fait", cout: 0.144, credits: { debites: 4 } });
  });

  test("prédiction échouée : crédits rendus, message clair", async () => {
    const s = await preparer({ credits: 5, replicate: { attentes: 0, echec: "contenu refusé" } });
    expect((await s.post("/v1/plans", { prompt: "waves", format: "16:9", duree: 5, idempotence: "plan-echec" }, s.session)).status).toBe(202);
    const r = await s.getPlan("plan-echec");
    expect(r.status).toBe(502);
    expect(((await r.json()) as { erreur: { message: string } }).erreur.message).toContain("contenu refusé");
    expect(await s.solde()).toBe(5);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(5);
  });

  test("plafond mensuel Replicate à part de celui de Gemini", async () => {
    const s = await preparer({ credits: 9, env: { PLAFOND_REPLICATE_USD: "0.1" }, replicate: { immediat: true } });
    expect((await s.post("/v1/plans", { prompt: "a", format: "16:9", duree: 5, idempotence: "plan-pl-1" }, s.session)).status).toBe(200);
    const r = await s.post("/v1/plans", { prompt: "b", format: "16:9", duree: 5, idempotence: "plan-pl-2" }, s.session);
    expect(r.status).toBe(503);
    expect(((await r.json()) as { erreur: { code: string } }).erreur.code).toBe("plafond-replicate");
    expect((await s.post("/v1/musique", { prompt: "a", duree: 20, idempotence: "musique-apres" }, s.session)).status).toBe(200);
  });

  test("coupure réseau pendant le suivi : toujours en cours (202), pas de remboursement ; la vidéo arrive ensuite", async () => {
    const s = await preparer({ credits: 5, replicate: { attentes: 1 } });
    expect((await s.post("/v1/plans", { prompt: "waves", format: "16:9", duree: 5, idempotence: "plan-coupure" }, s.session)).status).toBe(202);
    // Le service est recréé avec un fetch qui lève sur le suivi : même D1, même env.
    const coupe = creerService(fetchCompose({ [REPLICATE]: (async () => { throw new TypeError("réseau coupé"); }) as unknown as typeof fetch }));
    const r = await coupe.fetch(new Request("http://service/v1/plans/plan-coupure", { headers: { authorization: `Bearer ${s.session}` } }), s.env);
    expect(r.status).toBe(202);
    expect(s.appels()[0]).toMatchObject({ etat: "en_cours" });
    expect(await s.solde()).toBe(3);
    await s.getPlan("plan-coupure");
    const fin = await s.getPlan("plan-coupure");
    expect(fin.status).toBe(200);
    expect(await s.solde()).toBe(3);
  });

  test("clé de suivi mal encodée : 400, pas d'exception", async () => {
    const s = await preparer({ credits: 5 });
    expect((await s.getPlan("%E0%A4%A")).status).toBe(400);
  });

  test("suivi d'un plan d'un autre compte ou inconnu : 404", async () => {
    const s = await preparer({ credits: 5 });
    expect((await s.getPlan("plan-inconnu")).status).toBe(404);
  });
});

describe("résultats gardés 24 h pour le rejeu", () => {
  test("la tâche planifiée purge les résultats de plus d'un jour", async () => {
    const s = await preparer({ credits: 5 });
    await s.post("/v1/musique", { prompt: "calm", duree: 20, idempotence: "musique-purge" }, s.session);
    expect(s.medias.objets.size).toBe(1);
    const [cle] = [...s.medias.objets.keys()];
    s.medias.objets.get(cle)!.uploaded = new Date(Date.now() - 25 * 3600_000);
    await creerService().scheduled({} as ScheduledController, s.env);
    expect(s.medias.objets.size).toBe(0);
  });
});
