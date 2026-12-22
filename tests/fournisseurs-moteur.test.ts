// Lot 0.5, moteur en version publique (MS_APP_PUBLIQUE=1, comme l'app de bureau) : voix ElevenLabs, musique générée,
// images et plan par le service MotionStudio (Worker dans ce processus, servi par Bun.serve), contre les faux
// ElevenLabs, Gemini et Replicate. Coûts justes dans couts.json du film et dans D1, crédits débités une fois, jamais de
// treg. Mode local d'Alexis : treg reste le fournisseur. Aucun appel réel.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { d1Simule } from "./aides/d1-bun";
import { r2Memoire } from "./aides/r2-memoire";
import { creerService } from "../service/src/index";
import { crediter, ouvrirCompte, sommeMouvements } from "../service/src/grand-livre";
import type { Env } from "../service/src/config";
import { fauxElevenLabs } from "../service/scripts/faux-elevenlabs";
import { fauxGemini, fetchCompose } from "../service/scripts/faux-gemini";
import { fauxReplicate } from "../service/scripts/faux-replicate";
import { fournisseurMusiqueParDefaut } from "../src/musique/fournisseur";
import { fournisseurMediaParDefaut, fournisseurMediaService, TAUX_USD_EUR } from "../src/medias/fournisseur";
import type { ClientMediasService } from "../src/fournisseurs/client-service";
import { poserMusiqueGeneree } from "../src/musique/integrer";
import { candidatsImage, candidatsPlan, choisirCandidat } from "../src/medias/generer";
import { voixDuFilm } from "../src/voix/voix";
import { lireCouts } from "../src/couts";
import { coutVoixUsd, creditsVoix } from "../src/voix/elevenlabs";

const GEMINI = "http://gemini.faux";
const REPLICATE = "http://replicate.faux";
const ELEVEN = "http://elevenlabs.faux";
const ENV_AVANT = { ...process.env };
let serveur: ReturnType<typeof Bun.serve>;
let db: ReturnType<typeof d1Simule>;
let gemini: ReturnType<typeof fauxGemini>;
let replicate: ReturnType<typeof fauxReplicate>;
let eleven: ReturnType<typeof fauxElevenLabs>;
let session = "";
let dossier = "";

beforeAll(async () => {
  db = d1Simule();
  const env: Env = {
    DB: db, ENV: "local", CREDITS_OFFERTS: "0", MEDIAS: r2Memoire(),
    GEMINI_API_KEY: "cle-gemini-du-service", GEMINI_URL: GEMINI, REPLICATE_API_TOKEN: "r8_jeton-du-service", REPLICATE_URL: REPLICATE,
    ELEVENLABS_API_KEY: "sk-eleven-du-service", ELEVENLABS_URL: ELEVEN,
  };
  gemini = fauxGemini();
  replicate = fauxReplicate({ base: REPLICATE, attentes: 1 });
  eleven = fauxElevenLabs();
  const worker = creerService(fetchCompose({ [GEMINI]: gemini.fetch, [REPLICATE]: replicate.fetch, [ELEVEN]: eleven.fetch }));
  serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => worker.fetch(req, env) });
  const adresse = `http://127.0.0.1:${serveur.port}`;
  const post = (c: string, corps: unknown) => fetch(`${adresse}${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  await post("/v1/connexion", { email: "app@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  session = ((await (await post("/v1/connexion/verifier", { jeton })).json()) as { session: string }).session;
  await crediter(db, "app@exemple.fr", 30, "depart");
  // Le moteur comme dans l'app publique : réglages posés par l'app (app/principal/reglages.ts, envService).
  Object.assign(process.env, { MS_APP_PUBLIQUE: "1", MS_WORKER_URL: adresse, MS_WORKER_JETON: session });
  delete process.env.ELEVENLABS_API_KEY;

  dossier = mkdtempSync(join(tmpdir(), "ms-fournisseurs-moteur-"));
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  writeFileSync(join(dossier, "projet.json"), JSON.stringify({ sansSite: true, langue: "fr" }));
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify({ da, format: "16:9", scenes: [
    { type: "accroche", duree: 3, lignes: ["Un atelier en ville."], voix: { texte: "Un atelier en ville, ouvert à tous." } },
    { type: "accroche", duree: 3, lignes: ["Des outils partagés."], voix: { texte: "Des outils partagés, réservés en ligne." } },
    { type: "fin", duree: 4, marque: "Atelier", phrase: "Venez fabriquer.", cta: "atelier.fr" },
  ] }));
});

afterAll(() => {
  serveur?.stop(true);
  for (const k of ["MS_APP_PUBLIQUE", "MS_WORKER_URL", "MS_WORKER_JETON", "ELEVENLABS_API_KEY"]) {
    if (ENV_AVANT[k] === undefined) delete process.env[k]; else process.env[k] = ENV_AVANT[k];
  }
  if (dossier && process.env.MS_GARDER !== "1") rmSync(dossier, { recursive: true, force: true });
});

const appels = () => db.sqlite.query("SELECT route, etat, credits, modele, cout_usd FROM appels ORDER BY rowid").all() as { route: string; etat: string; credits: number; modele: string; cout_usd: number }[];

describe("choix du fournisseur", () => {
  test("mode local d'Alexis : treg ; version publique : le service ; version publique sans service : erreur claire", () => {
    expect(fournisseurMusiqueParDefaut("clip", {}).nom).toBe("lyria-clip");
    expect(fournisseurMediaParDefaut({}).nom).toStartWith("treg:");
    expect(fournisseurMusiqueParDefaut("clip", { MS_APP_PUBLIQUE: "1", MS_WORKER_URL: "http://s" }).nom).toBe("service");
    expect(fournisseurMediaParDefaut({ MS_APP_PUBLIQUE: "1", MS_WORKER_URL: "http://s" }).nom).toStartWith("service:");
    expect(() => fournisseurMusiqueParDefaut("clip", { MS_APP_PUBLIQUE: "1" })).toThrow(/MS_WORKER_URL/);
  });
});

describe("un film en version publique, tout par le service", () => {
  test("voix ElevenLabs, musique générée, images et plan : fichiers posés, coûts justes dans couts.json et D1", async () => {
    // Voix
    const v = await voixDuFilm(dossier, { moteur: "elevenlabs", voix: "faux-thomas-01" });
    expect(v.synthetisees).toBe(2);
    expect(v.film.scenes.filter((s) => s.voix?.fichier && existsSync(join(dossier, s.voix.fichier)))).toHaveLength(2);
    // Musique (le film fait moins de 30 s : Lyria 3 Clip)
    const m = await poserMusiqueGeneree(dossier, { humeur: "chaleureuse" });
    expect(existsSync(join(dossier, m.chemin))).toBe(true);
    expect(m.credit).toBe("Musique générée par Lyria (Google)");
    // Images : 3 candidats, puis le choix d'un candidat pour une scène image
    const im = await candidatsImage(dossier, { intention: "un atelier lumineux", format: "16:9" });
    expect(im.fichiers).toHaveLength(3);
    for (const f of im.fichiers) expect(readFileSync(join(dossier, f)).subarray(0, 2).toString("hex")).toBe("ffd8");
    const sb = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
    sb.scenes.splice(2, 0, { type: "image", duree: 3, image: "x.jpg", texte: "L'atelier" });
    writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(sb));
    choisirCandidat(dossier, 2, im.fichiers[0]);
    expect(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")).scenes[2].image).toBe(im.fichiers[0]);
    // Plan vidéo : un seul candidat de 5 s (le plafond de 0,50 € par film en tient 3 à 0,083 €)
    const p = await candidatsPlan(dossier, { intention: "des mains qui travaillent le bois", format: "16:9", duree: 5, n: 1 });
    expect(p.fichiers).toHaveLength(1);
    const ffprobe = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(dossier, p.fichiers[0])]);
    expect(Number(ffprobe.stdout.toString())).toBeCloseTo(5, 0);

    // couts.json du film
    const textes = ["Un atelier en ville, ouvert à tous.", "Des outils partagés, réservés en ligne."];
    const c = lireCouts(dossier);
    const lignes = (poste: string) => c.postes.filter((l) => l.poste === poste);
    expect(lignes("voix").map((l) => l.cout).sort()).toEqual(textes.map(coutVoixUsd).sort());
    expect(lignes("voix").every((l) => l.fournisseur === "service:eleven_multilingual_v2")).toBe(true);
    expect(lignes("musique")).toHaveLength(1);
    expect(lignes("musique")[0]).toMatchObject({ cout: 0.04, devise: "USD", fournisseur: "service:lyria-3-clip-preview" });
    expect(lignes("images").map((l) => [l.fournisseur, Math.round(l.cout * 1e6) / 1e6])).toEqual([
      ["service:gemini-nano-banana-3", Math.round(0.1008 * TAUX_USD_EUR * 1e6) / 1e6],
      ["service:bytedance/seedance-1-lite", Math.round(0.09 * TAUX_USD_EUR * 1e6) / 1e6],
    ]);

    // D1 : les mêmes coûts en dollars, les crédits débités une fois chacun
    const a = appels();
    expect(a.map((x) => x.route)).toEqual(["voix", "voix", "musique", "images", "plans"]);
    expect(a.every((x) => x.etat === "fait")).toBe(true);
    expect(a.filter((x) => x.route === "voix").map((x) => x.cout_usd).sort()).toEqual(textes.map(coutVoixUsd).sort());
    expect(a.find((x) => x.route === "musique")).toMatchObject({ cout_usd: 0.04, credits: 1 });
    expect(a.find((x) => x.route === "images")).toMatchObject({ cout_usd: 0.1008, credits: 1 });
    expect(a.find((x) => x.route === "plans")).toMatchObject({ cout_usd: 0.09, credits: 2 });
    const debites = textes.map(creditsVoix).reduce((s, x) => s + x, 0) + 1 + 1 + 2;
    const compte = await ouvrirCompte(db, "app@exemple.fr");
    expect(compte.solde).toBe(30 - debites);
    expect(await sommeMouvements(db, compte.id)).toBe(compte.solde);
    // Les fournisseurs n'ont vu que les clés du service, jamais une clé du client.
    expect(new Set(gemini.recues.map((r) => r.cle))).toEqual(new Set(["cle-gemini-du-service"]));
    expect(new Set(replicate.envois.map((r) => r.cle))).toEqual(new Set(["Bearer r8_jeton-du-service"]));
    expect(new Set(eleven.recues.filter((r) => r.methode === "POST").map((r) => r.cle))).toEqual(new Set(["sk-eleven-du-service"]));
  }, 120_000);

  test("musique déjà faite : ni nouvel appel ni nouveau débit (cache du film) ; durée changée : nouveau morceau", async () => {
    // Le film a gagné une scène image depuis : sa durée a changé, un nouveau morceau est demandé (une fois).
    await poserMusiqueGeneree(dossier, { humeur: "chaleureuse" });
    const avant = appels().length;
    expect(appels().filter((x) => x.route === "musique")).toHaveLength(2);
    await poserMusiqueGeneree(dossier, { humeur: "chaleureuse" });
    expect(appels().length).toBe(avant);
  }, 60_000);

  test("crédits épuisés : l'erreur du service remonte, couts.json inchangé", async () => {
    const compte = await ouvrirCompte(db, "app@exemple.fr");
    db.sqlite.query("UPDATE comptes SET solde = 0 WHERE id = ?1").run(compte.id);
    db.sqlite.query("INSERT INTO mouvements (compte, cle, type, credits, motif, date) VALUES (?1, 'vidage', 'ajout', ?2, 'test', ?3)").run(compte.id, -compte.solde, new Date().toISOString());
    const lignes = lireCouts(dossier).postes.length;
    await expect(candidatsImage(dossier, { intention: "un autre atelier", format: "1:1", n: 1 })).rejects.toThrow(/Crédits insuffisants/);
    expect(lireCouts(dossier).postes.length).toBe(lignes);
  });
});

describe("lot interrompu (retour du checker)", () => {
  test("3 plans dont le 2e échoue : le 1er, payé, est noté dans couts.json avant que l'erreur remonte", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-lot-partiel-"));
    try {
      writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da: { fond: "#fff", texte: "#111", accent: "#f50", police: null, logo: null }, scenes: [] }));
      const mp4 = Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x240:r=24:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-f", "mp4", "-movflags", "frag_keyframe+empty_moov", "-"]).stdout;
      let n = 0;
      const client = { plan: async () => { if (++n === 2) throw new Error("panne au 2e plan"); return { octets: new Uint8Array(mp4), mime: "video/mp4", modele: "bytedance/seedance-1-lite", cout: 0.09, duree: 5 }; } } as unknown as ClientMediasService;
      await expect(candidatsPlan(d, { intention: "vagues", duree: 5, n: 3 }, { fournisseur: fournisseurMediaService(client), reencoder: () => {} })).rejects.toThrow(/panne au 2e plan/);
      const c = lireCouts(d).postes;
      expect(c).toHaveLength(1);
      expect(c[0]).toMatchObject({ poste: "images", fournisseur: "service:bytedance/seedance-1-lite", devise: "EUR" });
      expect(c[0].cout).toBeCloseTo(0.09 * TAUX_USD_EUR, 9);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});
