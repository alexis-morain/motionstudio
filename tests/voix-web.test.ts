// Lot W6 : voix ElevenLabs par le service (faux ElevenLabs, sans clé), transcription de repli par Workers AI (simulé),
// interface des oreilles et cache des mots sur un stockage. Aucun appel réel.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { d1Simule } from "./aides/d1-bun";
import { creerService } from "../service/src/index";
import { crediter, depenseJour, depenseMois, ouvrirCompte, reserver, sommeMouvements } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { fauxElevenLabs, alignementRegulier } from "../service/scripts/faux-elevenlabs";
import { coutVoixUsd, creditsVoix, motsDepuisAlignement } from "../src/voix/elevenlabs";
import { avancerMots, ecouteurAvecRepli, ecouteurService, empreinteMotsWeb, ErreurEcoute, langueWhisper, motsDeVoixProjet, motsWhisperWeb, motsWorkersAi, type Ecouteur } from "../src/voix/ecoute";
import { empreinteMots } from "../src/voix/mots";
import { stockageMemoire } from "../src/stockage/stockage";

async function preparer(o: { env?: Partial<Env>; credits?: number; panne?: number; pannes?: number; ai?: Env["AI"] } = {}) {
  const db = d1Simule();
  // Crédits offerts à l'ouverture (lot 1.3) coupés : les soldes de ces tests sont tenus à la main.
  const env: Env = { DB: db, ENV: "local", CREDITS_OFFERTS: "0", ELEVENLABS_API_KEY: "sk-eleven-du-service", ...(o.ai ? { AI: o.ai } : {}), ...o.env };
  const faux = fauxElevenLabs({ panne: o.panne, pannes: o.pannes });
  const service = creerService(faux.fetch);
  const appeler = (chemin: string, init: RequestInit = {}) => service.fetch(new Request(`http://service${chemin}`, init), env);
  const post = (chemin: string, corps: unknown, session?: string) => appeler(chemin, {
    method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json", ...(session ? { authorization: `Bearer ${session}` } : {}) },
  });
  await post("/v1/connexion", { email: "client@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  if (o.credits) await crediter(db, "client@exemple.fr", o.credits, "depart");
  const compte = await ouvrirCompte(db, "client@exemple.fr");
  const viaService = ((u: string, i: RequestInit) => service.fetch(new Request(u, i), env)) as unknown as typeof fetch;
  return { db, env, faux, post, appeler, session, compte, viaService };
}

const TEXTE = "Plus de 600 outils SaaS, testés pour vous.";

describe("fonctions pures des voix", () => {
  test("alignement par caractère → mots datés", () => {
    const a = alignementRegulier("Bonjour à tous.", 1.5, 0);
    const mots = motsDepuisAlignement(a);
    expect(mots.map((m) => m.texte)).toEqual(["Bonjour", "à", "tous."]);
    expect(mots[0].debut).toBe(0);
    expect(mots[2].fin).toBeCloseTo(1.5, 2);
    for (let i = 1; i < mots.length; i++) expect(mots[i].debut).toBeGreaterThanOrEqual(mots[i - 1].fin);
    expect(motsDepuisAlignement(null)).toEqual([]);
  });

  test("crédits par tranche de 30 s (450 caractères), coût au caractère", () => {
    expect(creditsVoix("a".repeat(10))).toBe(1);
    expect(creditsVoix("a".repeat(450))).toBe(1);
    expect(creditsVoix("a".repeat(451))).toBe(2);
    expect(coutVoixUsd("a".repeat(1000))).toBeCloseTo(0.08, 6);
  });

  test("sorties de whisper (navigateur, Workers AI) lues sans marqueurs ni ponctuation seule", () => {
    expect(motsWhisperWeb([{ text: " Bonjour", startInSeconds: 0.1, endInSeconds: 0.4 }, { text: "[_BEG_]", startInSeconds: 0, endInSeconds: 0 }, { text: ",", startInSeconds: 0.4, endInSeconds: 0.4 }]))
      .toEqual([{ texte: "Bonjour", debut: 0.1, fin: 0.4 }]);
    expect(motsWorkersAi({ words: [{ word: "Salut", start: 0, end: 0.3 }] })).toEqual([{ texte: "Salut", debut: 0, fin: 0.3 }]);
    expect(motsWorkersAi({ segments: [{ words: [{ word: " a", start: 0, end: 0.1 }] }, { words: [{ word: "b", start: 0.2, end: 0.3 }] }] }).map((m) => m.texte)).toEqual(["a", "b"]);
    expect(avancerMots([{ texte: "a", debut: 0.1, fin: 0.3 }, { texte: "b", debut: 0.5, fin: 0.9 }], 0.15)).toEqual([{ texte: "a", debut: 0, fin: 0.15 }, { texte: "b", debut: 0.35, fin: 0.75 }]);
    expect(langueWhisper("fr")).toBe("french");
    expect(langueWhisper("en-US")).toBe("english");
  });

  test("empreinte des mots : la même dans le navigateur (WebCrypto) que sur le Mac (node:crypto)", async () => {
    const f = join(mkdtempSync(join(tmpdir(), "ms-empreinte-")), "v.wav");
    const octets = new Uint8Array(5000).map((_, i) => (i * 7) % 251);
    writeFileSync(f, octets);
    expect(await empreinteMotsWeb("Un texte accentué : été.", new Blob([octets]))).toBe(empreinteMots("Un texte accentué : été.", f));
  });

  test("mots d'une voix d'un projet : recalés sur le texte, gardés en cache, réécoutés si le texte change", async () => {
    const s = stockageMemoire();
    await s.ecrire("film", "voix/a.wav", new Uint8Array([1, 2, 3]));
    let ecoutes = 0;
    const oreille: Ecouteur = { nom: "fausse", async ecouter() { ecoutes++; return [{ texte: "bonjour", debut: 0.1, fin: 0.5 }, { texte: "monde", debut: 0.6, fin: 1 }]; } };
    const o = { texte: "Bonjour, le monde !", fichier: "voix/a.wav", sortie: "voix/a.mots.json", ecouteur: oreille, duree: 1.2 };
    const mots = await motsDeVoixProjet(s, "film", o);
    expect(mots.map((m) => m.texte).join(" ")).toBe("Bonjour, le monde !");
    expect(mots[0].debut).toBe(0.1);
    await motsDeVoixProjet(s, "film", o);
    expect(ecoutes).toBe(1);
    await motsDeVoixProjet(s, "film", { ...o, texte: "Bonjour le monde" });
    expect(ecoutes).toBe(2);
    // Temps donnés par la synthèse : pas d'écoute.
    await motsDeVoixProjet(s, "film", { ...o, texte: "Autre", motsConnus: [{ texte: "Autre", debut: 0, fin: 0.4 }] });
    expect(ecoutes).toBe(2);
  });

  test("repli des oreilles : l'oreille indisponible passe la main, une vraie erreur remonte", async () => {
    const absente: Ecouteur = { nom: "webgpu", async ecouter() { throw new ErreurEcoute("WebGPU absent", true); } };
    const cassee: Ecouteur = { nom: "cassée", async ecouter() { throw new Error("modèle corrompu"); } };
    const bonne: Ecouteur = { nom: "repli", async ecouter() { return [{ texte: "ok", debut: 0, fin: 1 }]; } };
    expect(await ecouteurAvecRepli(absente, bonne).ecouter(new Blob(), { langue: "fr" })).toEqual([{ texte: "ok", debut: 0, fin: 1 }]);
    await expect(ecouteurAvecRepli(cassee, bonne).ecouter(new Blob(), { langue: "fr" })).rejects.toThrow(/corrompu/);
    await expect(ecouteurAvecRepli(absente, absente).ecouter(new Blob(), { langue: "fr" })).rejects.toThrow(/aucune transcription/);
  });
});

describe("voix ElevenLabs par le service (faux ElevenLabs)", () => {
  test("synthèse : audio MP3, mots datés, crédits débités, clé du service jamais rendue ; rejouée sans refacturer", async () => {
    const s = await preparer({ credits: 5 });
    const corps = { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-scene-1-abc" };
    const r = await s.post("/v1/voix", corps, s.session);
    expect(r.status).toBe(200);
    const brut = await r.text();
    expect(brut).not.toContain("sk-eleven-du-service");
    const j = JSON.parse(brut) as { audio: string; format: string; mots: { texte: string; debut: number; fin: number }[]; credits: { debites: number; solde: number } };
    expect(j.format).toBe("mp3");
    expect(j.mots.map((m) => m.texte).join(" ")).toBe(TEXTE);
    expect(j.credits).toEqual({ debites: 1, solde: 4 });
    const mp3 = join(mkdtempSync(join(tmpdir(), "ms-voix-")), "v.mp3");
    writeFileSync(mp3, Buffer.from(j.audio, "base64"));
    const duree = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]).stdout.toString());
    expect(duree).toBeGreaterThan(1.5);
    expect(j.mots.at(-1)!.fin).toBeLessThanOrEqual(duree);
    // Requête vers ElevenLabs : la clé du service, le modèle, l'horodatage.
    const envoi = s.faux.recues.at(-1)!;
    expect(envoi.cle).toBe("sk-eleven-du-service");
    expect(envoi.url).toContain("/v1/text-to-speech/faux-thomas-01/with-timestamps");
    expect(envoi.corps).toMatchObject({ text: TEXTE, model_id: "eleven_multilingual_v2" });
    // Rejeu (réseau coupé côté client) : même réponse, aucun nouvel appel, aucun débit.
    const n = s.faux.recues.length;
    const r2 = await (await s.post("/v1/voix", corps, s.session)).json() as { rejoue: boolean; audio: string; credits: { solde: number } };
    expect(r2.rejoue).toBe(true);
    expect(r2.audio).toBe(j.audio);
    expect(r2.credits.solde).toBe(4);
    expect(s.faux.recues.length).toBe(n);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(4);
    // Dépense : dans le plafond du jour du compte, pas dans le plafond Anthropic du mois.
    expect(await depenseJour(s.db, s.compte.id)).toBeCloseTo(coutVoixUsd(TEXTE), 6);
    expect(await depenseMois(s.db)).toBe(0);
  }, 30_000);

  test("refus : sans session, sans crédit, texte trop long, voix invalide, sans clé d'idempotence", async () => {
    const s = await preparer({ credits: 0 });
    expect((await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "abcdefgh12" })).status).toBe(401);
    const r = await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "abcdefgh12" }, s.session);
    expect(r.status).toBe(402);
    expect((await r.json() as { erreur: { message: string } }).erreur.message).toMatch(/Crédits insuffisants : 1 nécessaires, 0 restants/);
    expect((await s.post("/v1/voix", { texte: "a".repeat(501), voix: "faux-thomas-01", idempotence: "abcdefgh12" }, s.session)).status).toBe(413);
    expect((await s.post("/v1/voix", { texte: TEXTE, voix: "../x", idempotence: "abcdefgh12" }, s.session)).status).toBe(400);
    expect((await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01" }, s.session)).status).toBe(400);
    expect(s.faux.recues.length).toBe(0);
  });

  test("panne d'ElevenLabs : crédits rendus, une seule fois", async () => {
    const s = await preparer({ credits: 3, panne: 500 });
    const r = await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-panne-1" }, s.session);
    expect(r.status).toBe(502);
    expect((await r.json() as { erreur: { message: string } }).erreur.message).toMatch(/Crédits rendus \(solde : 3\)/);
    expect((await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-panne-1" }, s.session)).status).toBe(502);
    expect((await ouvrirCompte(s.db, "client@exemple.fr")).solde).toBe(3);
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(3);
  });

  test("plafond mensuel des voix : propre à ElevenLabs, hors plafond Anthropic, rien débité au-delà", async () => {
    const s = await preparer({ credits: 5, env: { PLAFOND_ELEVENLABS_USD: "0.001" } });
    const r = await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-plafond-1" }, s.session);
    expect(r.status).toBe(503);
    expect((await r.json() as { erreur: { message: string } }).erreur.message).toMatch(/plafond mensuel de voix ElevenLabs \(0.001 \$\)/);
    expect((await ouvrirCompte(s.db, "client@exemple.fr")).solde).toBe(5);
    expect(s.faux.recues.length).toBe(0);
    // Sous le plafond : la voix passe et compte dans la dépense du mois des voix, pas dans celle d'Anthropic.
    const s2 = await preparer({ credits: 5, env: { PLAFOND_ELEVENLABS_USD: "1" } });
    expect((await s2.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-plafond-2" }, s2.session)).status).toBe(200);
    expect(await depenseMois(s2.db, new Date(), ["voix"])).toBeCloseTo(coutVoixUsd(TEXTE), 6);
    expect(await depenseMois(s2.db)).toBe(0);
  }, 30_000);

  test("service sans clé ElevenLabs (hors local) : message clair, rien débité", async () => {
    const s = await preparer({ credits: 3, env: { ELEVENLABS_API_KEY: undefined } });
    s.env.ENV = "production"; // après la connexion (mails simulés en local seulement)
    const r = await s.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "abcdefgh12" }, s.session);
    expect(r.status).toBe(503);
    expect((await ouvrirCompte(s.db, "client@exemple.fr")).solde).toBe(3);
  });

  test("liste des voix du compte ElevenLabs du service", async () => {
    const s = await preparer();
    const r = await s.appeler("/v1/voix", { headers: { authorization: `Bearer ${s.session}` } });
    expect(await r.json()).toEqual({ voix: [{ id: "faux-thomas-01", nom: "Thomas (faux)", langue: "fr" }] });
  });

  test("CORS pour le studio web d'une autre origine", async () => {
    const s = await preparer({ env: { STUDIO_ORIGINES: "http://127.0.0.1:4320" } });
    const r = await s.appeler("/v1/voix", { method: "OPTIONS", headers: { origin: "http://127.0.0.1:4320" } });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-methods")).toContain("POST");
    expect((await s.appeler("/v1/transcrire", { method: "OPTIONS", headers: { origin: "http://ailleurs.example" } })).status).toBe(403);
  });
});

describe("Workers AI simulé : transcription de repli et voix MeloTTS", () => {
  const ai = (sortie: unknown) => {
    const appels: { modele: string; entree: Record<string, unknown> }[] = [];
    return { appels, run: async (modele: string, entree: unknown) => { appels.push({ modele, entree: entree as Record<string, unknown> }); return sortie; } };
  };

  test("transcription : audio en base64 vers whisper-large-v3-turbo, mots datés en retour ; l'oreille du studio s'en sert", async () => {
    const faux = ai({ text: "Bonjour tout le monde", segments: [{ words: [{ word: "Bonjour", start: 0.1, end: 0.5 }, { word: "tout", start: 0.6, end: 0.8 }] }, { words: [{ word: "le", start: 0.8, end: 0.9 }, { word: "monde", start: 0.9, end: 1.3 }] }] });
    const s = await preparer({ ai: faux });
    const oreille = ecouteurService("http://service", s.session, s.viaService);
    const mots = await oreille.ecouter(new Blob([new Uint8Array([82, 73, 70, 70, 1, 2, 3])], { type: "audio/wav" }), { langue: "fr", amorce: "SaaS Radar." });
    expect(mots.map((m) => m.texte)).toEqual(["Bonjour", "tout", "le", "monde"]);
    expect(faux.appels[0].modele).toBe("@cf/openai/whisper-large-v3-turbo");
    expect(faux.appels[0].entree).toMatchObject({ audio: btoa(String.fromCharCode(82, 73, 70, 70, 1, 2, 3)), language: "fr", initial_prompt: "SaaS Radar." });
  });

  test("Workers AI sans crédit, mais limité : 60 appels par heure et par compte, coût au plafond du jour", async () => {
    const s = await preparer({ ai: ai({ words: [{ word: "ok", start: 0, end: 0.2 }] }) });
    const auth = { authorization: `Bearer ${s.session}`, "content-length": "4" };
    for (let i = 0; i < 60; i++) expect((await s.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(4), headers: auth })).status).toBe(200);
    const r = await s.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(4), headers: auth });
    expect(r.status).toBe(429);
    expect((await r.json() as { erreur: { message: string } }).erreur.message).toMatch(/60 par heure/);
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM appels WHERE route = 'transcription' AND etat = 'fait'").get()).toEqual({ n: 60 });
    expect(await sommeMouvements(s.db, s.compte.id)).toBe(0); // aucun crédit
    // Plafond du jour du compte atteint (voix ElevenLabs déjà dites) : MeloTTS refusé aussi.
    const s2 = await preparer({ credits: 5, ai: ai({ audio: "SUQz" }), env: { PLAFOND_JOUR_COMPTE_USD: "0.003" } });
    expect((await s2.post("/v1/voix", { texte: "court", voix: "faux-thomas-01", idempotence: "voix-jour-1" }, s2.session)).status).toBe(200);
    expect((await s2.post("/v1/voix", { texte: TEXTE.repeat(10), moteur: "melotts" }, s2.session)).status).toBe(200);
    expect((await s2.post("/v1/voix", { texte: TEXTE, voix: "faux-thomas-01", idempotence: "voix-jour-2" }, s2.session)).status).toBe(429);
  }, 30_000);

  test("limite horaire atomique : 70 transcriptions simultanées, exactement 60 passent", async () => {
    const s = await preparer({ ai: ai({ words: [] }) });
    const auth = { authorization: `Bearer ${s.session}`, "content-length": "4" };
    const r = await Promise.all(Array.from({ length: 70 }, () => s.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(4), headers: auth })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(60);
    expect(r.filter((x) => x.status === 429)).toHaveLength(10);
    expect(s.db.sqlite.query("SELECT COUNT(*) AS n FROM appels WHERE route = 'transcription'").get()).toEqual({ n: 60 });
  }, 30_000);

  test("grand livre : la limite horaire est tenue par la requête d'insertion, même sans passer par la route", async () => {
    const db = d1Simule();
    await crediter(db, "a@b.fr", 1, "k");
    const c = await ouvrirCompte(db, "a@b.fr");
    const r = await Promise.all(Array.from({ length: 8 }, (_, i) => reserver(db, c.id, `t-${i}`, "transcription", 0, { limiteHeure: 5 })));
    expect(r.filter((x) => x.etat === "reserve")).toHaveLength(5);
    expect(r.filter((x) => x.etat === "limite-heure")).toHaveLength(3);
    // Une autre route n'est pas comptée.
    expect((await reserver(db, c.id, "m-1", "melotts", 0, { limiteHeure: 5 })).etat).toBe("reserve");
  });

  test("transcription : sans Workers AI, l'oreille se dit indisponible ; audio trop gros refusé", async () => {
    const s = await preparer();
    const oreille = ecouteurService("http://service", s.session, s.viaService);
    const e = await oreille.ecouter(new Blob([new Uint8Array(10)]), { langue: "fr" }).catch((x) => x);
    expect(e).toBeInstanceOf(ErreurEcoute);
    expect((e as ErreurEcoute).indisponible).toBe(true);
    const s2 = await preparer({ ai: ai({}) });
    const auth = { authorization: `Bearer ${s2.session}` };
    expect((await s2.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(9 * 1024 * 1024), headers: { ...auth, "content-length": String(9 * 1024 * 1024) } })).status).toBe(413);
    // Sans content-length : 411 ; un content-length qui ment est rattrapé par la lecture bornée.
    expect((await s2.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(10), headers: auth })).status).toBe(411);
    expect((await s2.appeler("/v1/transcrire", { method: "POST", body: new Uint8Array(9 * 1024 * 1024), headers: { ...auth, "content-length": "10" } })).status).toBe(413);
  });

  test("voix MeloTTS : sans crédit, audio rendu, pas de mots (whisper les donnera)", async () => {
    const faux = ai({ audio: "SUQz" });
    const s = await preparer({ ai: faux, credits: 0 });
    const r = await s.post("/v1/voix", { texte: TEXTE, moteur: "melotts", langue: "fr" }, s.session);
    expect(await r.json()).toEqual({ audio: "SUQz", format: "mp3", mots: [] });
    expect(faux.appels[0]).toEqual({ modele: "@cf/myshell-ai/melotts", entree: { prompt: TEXTE, lang: "fr" } });
  });
});

describe("voix d'un projet sur le stockage (studio web)", () => {
  const { encoderWav, dureeWav } = require("../src/son/wav") as typeof import("../src/son/wav");
  const { voixDuProjet, syntheseService } = require("../src/voix/voix-projet") as typeof import("../src/voix/voix-projet");
  const { reglageVoixGratuite, MESSAGE_SANS_VOIX_GRATUITE } = require("../src/voix/gratuite") as typeof import("../src/voix/gratuite");
  const { filmCourt } = require("./aides/film-court") as typeof import("./aides/film-court");
  const { stockageDisque } = require("../src/stockage/disque") as typeof import("../src/stockage/disque");

  test("coût annoncé avant un rendu : toutes les voix qui seront vraiment resynthétisées (fichier attendu absent)", async () => {
    const { voixAFaireProjet, voixDuProjet } = require("../src/voix/voix-projet") as typeof import("../src/voix/voix-projet");
    const parent = mkdtempSync(join(tmpdir(), "ms-voix-projet-"));
    filmCourt(join(parent, "film"));
    const s = stockageDisque(parent);
    const sb = JSON.parse(await (await s.lire("film", "storyboard.json"))!.text());
    sb.voixOff = { moteur: "elevenlabs", voix: "v1" };
    sb.scenes[0].voix = { texte: "Un premier texte, assez court." };
    sb.scenes[1].voix = { texte: "Un second texte." }; // deux voix : 2 crédits
    await s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    const wav = encoderWav(new Float32Array(48000), 48000);
    const o = { synthese: () => ({ moteur: "elevenlabs" as const, synthetiser: async () => ({ audio: new Blob([wav]) }) }), versWav: async (a: Blob) => ({ wav: a, duree: 1 }), lexique: "a = b" };
    const film = () => s.lire("film", "storyboard.json").then(async (b) => JSON.parse(await b!.text()));
    expect(await voixAFaireProjet(s, "film", await film(), o.lexique)).toEqual({ aSynthetiser: 2, credits: 2, motsManquants: false });
    await voixDuProjet(s, "film", o);
    expect(await voixAFaireProjet(s, "film", await film(), o.lexique)).toEqual({ aSynthetiser: 0, credits: 0, motsManquants: false });
    // La scène garde son ancien voix.fichier, mais la voix choisie a changé : la voix sera refaite, donc payée.
    const f = await film();
    f.voixOff = { moteur: "elevenlabs", voix: "v2" };
    expect((await voixAFaireProjet(s, "film", f, o.lexique)).credits).toBe(2);
    // Voix du Mac : rien à payer, mais toujours à refaire.
    f.voixOff = { moteur: "mac", voix: "Thomas" };
    expect(await voixAFaireProjet(s, "film", f, o.lexique)).toEqual({ aSynthetiser: 2, credits: 0, motsManquants: false });
    // Sous-titres demandés sans mots : à faire (sans crédit).
    const g = await film();
    g.sousTitres = true;
    expect((await voixAFaireProjet(s, "film", g, o.lexique)).motsManquants).toBe(true);
  });

  test("WAV : écrit puis relu (durée), autre fichier refusé", () => {
    const w = encoderWav(new Float32Array(48000 * 2.5), 48000);
    expect(dureeWav(w)).toBe(2.5);
    const vrai = join(mkdtempSync(join(tmpdir(), "ms-wav-")), "v.wav");
    writeFileSync(vrai, w);
    const p = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=sample_rate,channels:format=duration", "-of", "json", vrai]);
    expect(JSON.parse(p.stdout.toString())).toMatchObject({ streams: [{ sample_rate: "48000", channels: 1 }], format: { duration: "2.500000" } });
    expect(dureeWav(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  test("voix gratuite pas choisie : message clair", () => {
    expect(() => reglageVoixGratuite(null)).toThrow(MESSAGE_SANS_VOIX_GRATUITE);
    expect(MESSAGE_SANS_VOIX_GRATUITE).toMatch(/pas encore choisie/);
  });

  test("ElevenLabs par le service : voix écrites en WAV, mots de l'alignement, lexique appliqué au texte dit, rien refait la 2e fois", async () => {
    const svc = await preparer({ credits: 10 });
    const parent = mkdtempSync(join(tmpdir(), "ms-voix-projet-"));
    filmCourt(join(parent, "film"));
    const s = stockageDisque(parent);
    const sb = JSON.parse(await (await s.lire("film", "storyboard.json"))!.text());
    sb.sousTitres = true;
    sb.scenes[0].voix = { texte: "Plus de 600 outils SaaS, testés pour vous." };
    await s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    let decodages = 0;
    const versWav = async (audio: Blob) => {
      decodages++;
      // Bun n'a pas de Web Audio : ffmpeg tient le rôle du décodeur du navigateur.
      const d = mkdtempSync(join(tmpdir(), "ms-dec-"));
      writeFileSync(join(d, "a"), new Uint8Array(await audio.arrayBuffer()));
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-i", join(d, "a"), "-ar", "48000", "-ac", "1", join(d, "a.wav")]);
      const w = new Uint8Array(await Bun.file(join(d, "a.wav")).arrayBuffer());
      return { wav: new Blob([w]), duree: dureeWav(w)! };
    };
    const synthese = () => syntheseService("http://service", svc.session, "elevenlabs", svc.viaService);
    const o = { synthese, versWav, lexique: "SaaS = Sass", reglage: { moteur: "elevenlabs" as const, voix: "faux-thomas-01" } };
    const r = await voixDuProjet(s, "film", o);
    expect(r.synthetisees).toBe(1);
    expect(svc.faux.recues.at(-1)!.corps).toMatchObject({ text: "Plus de 600 outils Sass, testés pour vous." });
    const v = r.film.scenes[0].voix!;
    expect(v.fichier).toMatch(/^voix\/[0-9a-f]{12}\.wav$/);
    expect(v.duree).toBeGreaterThan(1.5);
    expect(v.mots!.map((m) => m.texte).join(" ")).toBe("Plus de 600 outils SaaS, testés pour vous.");
    expect(r.film.scenes[0].duree).toBeGreaterThanOrEqual(v.duree);
    const enregistre = JSON.parse(await (await s.lire("film", "storyboard.json"))!.text());
    expect(enregistre.voixOff).toEqual({ moteur: "elevenlabs", voix: "faux-thomas-01" });
    expect(enregistre.scenes[0].voix.mots.length).toBe(8);
    expect(await s.lire("film", v.fichier.replace(".wav", ".mots.json"))).not.toBeNull();
    // Deuxième passage : rien de synthétisé, rien de débité, rien de décodé (durée lue dans l'en-tête WAV).
    const appels = svc.faux.recues.length;
    const d0 = decodages;
    const r2 = await voixDuProjet(s, "film", o);
    expect(r2.synthetisees).toBe(0);
    expect(svc.faux.recues.length).toBe(appels);
    expect(decodages).toBe(d0);
    expect((await ouvrirCompte(svc.db, "client@exemple.fr")).solde).toBe(9);
  }, 30_000);

  test("panne passagère d'ElevenLabs : le second « Générer les voix » réussit sous la même clé, un seul débit", async () => {
    const svc = await preparer({ credits: 10, pannes: 1 });
    const parent = mkdtempSync(join(tmpdir(), "ms-voix-projet-"));
    filmCourt(join(parent, "film"));
    const s = stockageDisque(parent);
    const sb = JSON.parse(await (await s.lire("film", "storyboard.json"))!.text());
    sb.scenes[0].voix = { texte: TEXTE };
    await s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    const versWav = async (audio: Blob) => {
      const d = mkdtempSync(join(tmpdir(), "ms-dec-"));
      writeFileSync(join(d, "a"), new Uint8Array(await audio.arrayBuffer()));
      Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-i", join(d, "a"), "-ar", "48000", "-ac", "1", join(d, "a.wav")]);
      const w = new Uint8Array(await Bun.file(join(d, "a.wav")).arrayBuffer());
      return { wav: new Blob([w]), duree: dureeWav(w)! };
    };
    const o = { synthese: () => syntheseService("http://service", svc.session, "elevenlabs", svc.viaService), versWav, reglage: { moteur: "elevenlabs" as const, voix: "faux-thomas-01" } };
    await expect(voixDuProjet(s, "film", o)).rejects.toThrow(/Crédits rendus \(solde : 10\)/);
    const cles = (svc.db.sqlite.query("SELECT cle FROM appels").all() as { cle: string }[]).map((x) => x.cle);
    const r = await voixDuProjet(s, "film", o);
    expect(r.synthetisees).toBe(1);
    // Même clé côté client pour les deux essais ; l'échec est gardé sous une clé renommée.
    const apres = svc.db.sqlite.query("SELECT cle, etat FROM appels ORDER BY rowid").all() as { cle: string; etat: string }[];
    expect(apres.map((x) => x.etat)).toEqual(["echec", "fait"]);
    expect(apres[1].cle).toBe(cles[0]);
    expect(apres[0].cle.startsWith(`${cles[0]}#echec-`)).toBe(true);
    expect((await ouvrirCompte(svc.db, "client@exemple.fr")).solde).toBe(9);
    expect(await sommeMouvements(svc.db, svc.compte.id)).toBe(9);
  }, 30_000);

  test("sans oreille ni temps donnés (MeloTTS sans whisper) : voix gardée, sous-titres en attente", async () => {
    const parent = mkdtempSync(join(tmpdir(), "ms-voix-projet-"));
    filmCourt(join(parent, "film"));
    const s = stockageDisque(parent);
    const sb = JSON.parse(await (await s.lire("film", "storyboard.json"))!.text());
    sb.sousTitres = true;
    await s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    const wav = encoderWav(new Float32Array(48000), 48000);
    const r = await voixDuProjet(s, "film", {
      synthese: () => ({ moteur: "gratuite", synthetiser: async () => ({ audio: new Blob([wav]) }) }),
      versWav: async (a) => ({ wav: a, duree: dureeWav(new Uint8Array(await a.arrayBuffer()))! }),
      reglage: { moteur: "gratuite", voix: "defaut" },
    });
    expect(r.sansMots).toBe(1);
    expect(r.film.scenes[0].voix!.fichier).toMatch(/\.wav$/);
    expect(r.film.scenes[0].voix!.mots).toBeUndefined();
  });
});
