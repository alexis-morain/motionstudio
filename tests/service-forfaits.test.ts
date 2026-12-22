// Forfaits côté Worker (lot 1.3) : crédits offerts à l'ouverture (une fois), forfait posé (endroit de Stripe) et
// échu, jeton de forfait signé et vérifiable par le client, durée du storyboard limitée par le forfait. D1 simulé.
import { describe, expect, test } from "bun:test";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { creditsStoryboard, FORFAITS, GRILLE_CREDITS, type Env } from "../service/src/config";
import { forfaitDuCompte, poserForfait, verserCreditsDuMois } from "../service/src/forfaits";
import { adresseCanonique } from "../service/src/adresses";
import { sommeMouvements } from "../service/src/grand-livre";
import { clePubliqueDe, genererClesForfait, verifierJeton } from "../src/forfait/jeton";
import { enTetesAppareil, neuveCleAppareil, type CleAppareil } from "../src/forfait/appareil";
import { LIMITES_DECOUVERTE } from "../src/forfait/decision";

// Le client n'applique plus le jeton (projet libre : decisionForfait rend toujours « sans limite ») ; le jeton du service
// reste signé, lié à l'appareil et borné dans le temps, ce que le service garantit : on le vérifie directement.
const contenuDuJeton = async (jeton: string, clePublique: string, appareil: string, maintenant?: Date) => {
  const v = await verifierJeton(jeton, clePublique, maintenant);
  return v.ok && v.contenu.appareil === appareil ? v.contenu : null;
};

async function preparer(env: Partial<Env> = {}) {
  const db = d1Simule();
  const cles = await genererClesForfait();
  const e: Env = { DB: db, ENV: "local", ANTHROPIC_API_KEY: "sk-organisation", FORFAIT_CLE_PRIVEE: cles.privee, ...env };
  // Anthropic simulé : répond « {} » avec le modèle demandé.
  const service = creerService((async (_u: string, i: RequestInit) => new Response(JSON.stringify({ model: JSON.parse(String(i.body)).model, content: [{ type: "text", text: "{}" }], usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn" }))) as unknown as typeof fetch);
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), e);
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) } });
  const connecter = async (email: string) => {
    await post("/v1/connexion", { email });
    const mail = db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string };
    const jeton = /jeton=([0-9a-f]{64})/.exec(mail.corps)![1];
    return (await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string; solde: number });
  };
  const id = (email: string) => (db.sqlite.query("SELECT id FROM comptes WHERE email = ?1").get(email) as { id: string }).id;
  return { db, env: e, cles, appeler, post, connecter, id };
}
const auth = (session: string) => ({ headers: { authorization: `Bearer ${session}` } });
// Demande de jeton par une installation : session et clé d'appareil (preuve de possession).
const APPAREIL = await neuveCleAppareil();
const pourAppareil = async (session: string, c: CleAppareil = APPAREIL, quand?: Date) => ({ headers: { authorization: `Bearer ${session}`, ...(await enTetesAppareil(c, quand)) } });

describe("forfaits : grille et crédits offerts", () => {
  test("grille provisoire du plan : gratuit avec filigrane et 30 s, payants sans filigrane ; storyboard 3 crédits jusqu'à 30 s puis 1 par tranche", () => {
    expect(FORFAITS.decouverte.limites).toEqual(LIMITES_DECOUVERTE);
    expect(Object.values(FORFAITS).filter((f) => f.limites.filigrane).map((f) => f.limites.forfait)).toEqual(["decouverte"]);
    expect(FORFAITS.solo.limites.marques).toBe(1);
    expect(FORFAITS.pro).toMatchObject({ limites: { marques: 3, lots: true } });
    expect(FORFAITS.studio.limites.marques).toBeNull();
    expect([creditsStoryboard(30), creditsStoryboard(60), creditsStoryboard(120)]).toEqual([3, 4, 6]);
    expect(GRILLE_CREDITS.storyboardJusqua30s).toBe(3);
  });

  test("10 crédits offerts à l'ouverture, une seule fois ; le solde reste la somme du grand livre", async () => {
    const s = await preparer();
    expect((await s.connecter("neuf@exemple.fr")).solde).toBe(10);
    expect((await s.connecter("neuf@exemple.fr")).solde).toBe(10); // deuxième connexion : rien de plus
    expect(await sommeMouvements(s.db, s.id("neuf@exemple.fr"))).toBe(10);
    const t = await preparer({ CREDITS_OFFERTS: "0" });
    expect((await t.connecter("zero@exemple.fr")).solde).toBe(0);
  });
});

describe("crédits offerts : une fois par boîte", () => {
  test("adresse canonique : minuscules, sans +alias, sans points ni googlemail pour Gmail", () => {
    expect(adresseCanonique("Jean.Dupont+essai@GMail.com")).toBe("jeandupont@gmail.com");
    expect(adresseCanonique("j.e.a.n.dupont@googlemail.com")).toBe("jeandupont@gmail.com");
    expect(adresseCanonique("Marie.Curie+x@exemple.fr")).toBe("marie.curie@exemple.fr"); // points gardés hors Gmail
  });

  test("alias de la même boîte : un seul compte reçoit l'offre ; domaine jetable : aucune", async () => {
    const s = await preparer({ DOMAINES_JETABLES: "yopmail.com, mailinator.com" });
    expect((await s.connecter("jean.dupont@gmail.com")).solde).toBe(10);
    expect((await s.connecter("Jean.Dupont+2@gmail.com")).solde).toBe(0);
    expect((await s.connecter("jeandupont+3@googlemail.com")).solde).toBe(0);
    expect((await s.connecter("quelquun@yopmail.com")).solde).toBe(0);
    expect((await s.connecter("autre@exemple.fr")).solde).toBe(10);
    expect(s.db.sqlite.query("SELECT adresse FROM offres ORDER BY adresse").all()).toEqual([{ adresse: "autre@exemple.fr" }, { adresse: "jeandupont@gmail.com" }]);
  });
});

describe("forfaits : jeton signé", () => {
  test("GET /v1/forfait : jeton du gratuit, vérifiable par la clé publique ; filigrane décidé côté client", async () => {
    const s = await preparer();
    const { session } = await s.connecter("a@exemple.fr");
    const r = await (await s.appeler("/v1/forfait", await pourAppareil(session))).json() as { forfait: string; jeton: string; limites: unknown; clePublique?: string };
    expect(r.forfait).toBe("decouverte");
    expect(r.limites).toEqual(LIMITES_DECOUVERTE);
    // En local seulement, la clé publique accompagne le jeton (studio web de développement).
    expect(r.clePublique).toBe(await clePubliqueDe(s.cles.privee));
    expect(s.cles.publique).toBe(r.clePublique!);
    expect(await contenuDuJeton(r.jeton, s.cles.publique, APPAREIL.publique)).toMatchObject({ limites: { filigrane: true, forfait: "decouverte" } });
    expect((await s.appeler("/v1/forfait")).status).toBe(401);
  });

  test("forfait posé (endroit de Stripe) : jeton sans filigrane jusqu'à la fin ; échu, retour au gratuit", async () => {
    const s = await preparer();
    const { session } = await s.connecter("b@exemple.fr");
    const compte = s.id("b@exemple.fr");
    const fin = new Date(Date.now() + 3 * 86_400_000).toISOString();
    await poserForfait(s.db, compte, "solo", { source: "stripe", reference: "sub_test", jusqua: fin });
    const r = await (await s.appeler("/v1/forfait", await pourAppareil(session))).json() as { forfait: string; jeton: string; expire: string };
    expect(r.forfait).toBe("solo");
    expect(r.expire).toBe(fin); // le jeton ne vaut pas plus longtemps que le forfait
    expect(await contenuDuJeton(r.jeton, s.cles.publique, APPAREIL.publique)).toMatchObject({ limites: { filigrane: false, forfait: "solo" } });
    // Le même jeton copié sur une autre installation (autre clé d'appareil) : filigrane.
    expect(await contenuDuJeton(r.jeton, s.cles.publique, (await neuveCleAppareil()).publique)).toBeNull();
    // Après la fin : gratuit, et l'ancien jeton a expiré avec lui.
    const apres = new Date(Date.parse(fin) + 1000);
    expect((await forfaitDuCompte(s.db, compte, apres)).forfait).toBe("decouverte");
    expect(await contenuDuJeton(r.jeton, s.cles.publique, APPAREIL.publique, apres)).toBeNull();
    expect(s.db.sqlite.query("SELECT forfait, source, reference FROM historique_forfaits").all()).toEqual([{ forfait: "solo", source: "stripe", reference: "sub_test" }]);
    await expect(poserForfait(s.db, compte, "illimite", { source: "admin" })).rejects.toThrow(/inconnu/);
    // Crédits d'une échéance : une fois par facture.
    expect(await verserCreditsDuMois(s.db, compte, "solo", "in_1")).toBe(true);
    expect(await verserCreditsDuMois(s.db, compte, "solo", "in_1")).toBe(false);
    expect(await sommeMouvements(s.db, compte)).toBe(10 + 100);
  });

  test("studio web d'une autre origine : CORS sur /v1/forfait pour les origines permises seulement", async () => {
    const s = await preparer({ STUDIO_ORIGINES: "http://studio.local" });
    const { session } = await s.connecter("cors@exemple.fr");
    const pre = await s.appeler("/v1/forfait", { method: "OPTIONS", headers: { origin: "http://studio.local" } });
    expect(pre.status).toBe(204);
    const r = await s.appeler("/v1/forfait", { headers: { origin: "http://studio.local", ...(await pourAppareil(session)).headers } });
    expect(r.headers.get("access-control-allow-origin")).toBe("http://studio.local");
    expect((await s.appeler("/v1/forfait", { method: "OPTIONS", headers: { origin: "http://autre.local" } })).status).toBe(403);
    expect((await s.appeler("/v1/forfait", { method: "POST", headers: auth(session).headers })).status).toBe(405);
  });

  test("appareils : preuve exigée, 3 par compte, un appareil oublié 30 jours libère sa place", async () => {
    const s = await preparer();
    const { session } = await s.connecter("app@exemple.fr");
    expect((await s.appeler("/v1/forfait", auth(session))).status).toBe(400); // sans clé d'appareil
    const vieille = await pourAppareil(session, APPAREIL, new Date(Date.now() - 10 * 60_000));
    expect((await s.appeler("/v1/forfait", vieille)).status).toBe(400); // preuve de plus de 5 minutes
    const fausse = await pourAppareil(session);
    fausse.headers["x-appareil"] = (await neuveCleAppareil()).publique; // preuve signée par une autre clé
    expect((await s.appeler("/v1/forfait", fausse)).status).toBe(400);
    const cles = await Promise.all([0, 1, 2, 3].map(() => neuveCleAppareil()));
    for (const c of cles.slice(0, 3)) expect((await s.appeler("/v1/forfait", await pourAppareil(session, c))).status).toBe(200);
    const quatrieme = await s.appeler("/v1/forfait", await pourAppareil(session, cles[3]));
    expect(quatrieme.status).toBe(403);
    expect((await quatrieme.json() as { erreur: { message: string } }).erreur.message).toMatch(/3 appareils/);
    expect((await s.appeler("/v1/forfait", await pourAppareil(session, cles[0]))).status).toBe(200); // un appareil connu repasse
    s.db.sqlite.query("UPDATE appareils SET vu = '2026-01-01T00:00:00.000Z' WHERE cle = ?1").run(cles[1].publique);
    expect((await s.appeler("/v1/forfait", await pourAppareil(session, cles[3]))).status).toBe(200);
    const r = await (await s.appeler("/v1/forfait", await pourAppareil(session, cles[3]))).json() as { jeton: string };
    expect(JSON.parse(Buffer.from(r.jeton.split(".")[1], "base64url").toString()).appareil).toBe(cles[3].publique);
  });

  test("sans clé privée configurée : 503, aucun jeton", async () => {
    const s = await preparer({ FORFAIT_CLE_PRIVEE: undefined });
    const { session } = await s.connecter("c@exemple.fr");
    expect((await s.appeler("/v1/forfait", await pourAppareil(session))).status).toBe(503);
  });

  test("hors local, la clé publique n'est pas servie (elle est figée dans l'app)", async () => {
    const s = await preparer();
    const { session } = await s.connecter("d@exemple.fr");
    s.env.ENV = "production";
    const r = await (await s.appeler("/v1/forfait", await pourAppareil(session))).json() as Record<string, unknown>;
    expect(r.clePublique).toBeUndefined();
    expect(typeof r.jeton).toBe("string");
  });
});

describe("forfaits : limites tenues par le Worker", () => {
  test("storyboard plus long que le forfait : refusé avant tout débit ; dans la limite, débité selon la grille", async () => {
    const s = await preparer();
    const { session } = await s.connecter("e@exemple.fr");
    const donnees = (duree: number | "auto", modele = "lancement") => ({ etude: { url: "", titre: "Essai", description: "", h1: "Essai", h2: [], boutons: [], paragraphes: [], langue: "fr" }, brief: "essai", options: { modele, duree } });
    const long = await s.post("/v1/claude/storyboard", { donnees: donnees(60), idempotence: "storyboard-long" }, session);
    expect(long.status).toBe(403);
    expect((await long.json() as { erreur: { code: string; message: string } }).erreur).toMatchObject({ code: "forfait", message: expect.stringMatching(/30 s/) });
    expect(s.db.sqlite.query("SELECT solde FROM comptes").get()).toEqual({ solde: 10 });
    // Explainer en auto (35 à 60 s) : aussi au-delà du gratuit.
    expect((await s.post("/v1/claude/storyboard", { donnees: donnees("auto", "explainer"), idempotence: "storyboard-auto" }, session)).status).toBe(403);
    await poserForfait(s.db, s.id("e@exemple.fr"), "solo", { source: "admin" });
    const ok = await s.post("/v1/claude/storyboard", { donnees: donnees(60), idempotence: "storyboard-solo" }, session);
    expect(ok.status).toBe(200);
    expect((await ok.json() as { credits: { debites: number } }).credits.debites).toBe(4);
  });
});
