// Lot 0.5, studio web : voix ElevenLabs, musique générée, images et plan d'un projet sur l'interface de stockage, par
// le service (Worker dans ce processus) contre les faux ElevenLabs, Gemini et Replicate. Coûts dans couts.json du
// projet et dans D1, plafonds par film, choix d'un candidat par l'API du studio web, détail du projet. Décodage et
// coupe de l'audio par ffmpeg ici (Web Audio dans la page). Aucun appel réel.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
import { clientMediasService } from "../src/fournisseurs/client-service";
import { genererPourSceneProjet } from "../src/medias/medias-projet";
import { empreinteMedia } from "../src/medias/generer";
import { empreinteMusique } from "../src/musique/generer";
import { empreinteMusiqueWeb, musiqueAFaireProjet, poserMusiqueProjet } from "../src/musique/musique-projet";
import { empreinteMediaWeb } from "../src/medias/medias-projet";
import { syntheseService, voixDuProjet } from "../src/voix/voix-projet";
import { stockageMemoire, lireJson } from "../src/stockage/stockage";
import { lireCoutsProjet } from "../src/stockage/couts";
import { creerApiWeb } from "../src/stockage/api-web";
import { detailProjet } from "../src/stockage/projets";
import { coutVoixUsd } from "../src/voix/elevenlabs";
import { encoderWav, dureeWav } from "../src/son/wav";

const GEMINI = "http://gemini.faux";
const REPLICATE = "http://replicate.faux";
const ELEVEN = "http://elevenlabs.faux";

// Ce que fait la page avec Web Audio, fait ici par ffmpeg sur des fichiers temporaires.
function ffmpegSurBlob(entree: Uint8Array, args: string[], ext: string): Uint8Array {
  const d = mkdtempSync(join(tmpdir(), "ms-medias-web-"));
  try {
    writeFileSync(join(d, "e"), entree);
    const c = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-i", join(d, "e"), ...args, join(d, `s.${ext}`)]);
    if (c.exitCode !== 0) throw new Error(c.stderr.toString());
    return new Uint8Array(readFileSync(join(d, `s.${ext}`)));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
const couper = async (brut: Blob, duree: number, fondu: number) => {
  const o = ffmpegSurBlob(new Uint8Array(await brut.arrayBuffer()), ["-t", duree.toFixed(3), "-af", `afade=t=out:st=${(duree - fondu).toFixed(3)}:d=${fondu}`, "-ar", "48000", "-ac", "1"], "wav");
  return new Blob([o as BlobPart], { type: "audio/wav" });
};
const pcm = async (audio: Blob, hz: number) => {
  const o = ffmpegSurBlob(new Uint8Array(await audio.arrayBuffer()), ["-ac", "1", "-ar", String(hz), "-f", "f32le"], "raw");
  return new Float32Array(o.buffer, o.byteOffset, o.byteLength / 4);
};
const versWav = async (audio: Blob) => {
  const o = ffmpegSurBlob(new Uint8Array(await audio.arrayBuffer()), ["-ar", "48000", "-ac", "1"], "wav");
  return { wav: new Blob([o as BlobPart], { type: "audio/wav" }), duree: dureeWav(o) ?? 0 };
};

async function preparer(credits = 30) {
  const db = d1Simule();
  const env: Env = {
    DB: db, ENV: "local", CREDITS_OFFERTS: "0", MEDIAS: r2Memoire(),
    GEMINI_API_KEY: "cle-gemini-du-service", GEMINI_URL: GEMINI, REPLICATE_API_TOKEN: "r8_jeton-du-service", REPLICATE_URL: REPLICATE,
    ELEVENLABS_API_KEY: "sk-eleven-du-service", ELEVENLABS_URL: ELEVEN,
  };
  const worker = creerService(fetchCompose({ [GEMINI]: fauxGemini().fetch, [REPLICATE]: fauxReplicate({ base: REPLICATE, attentes: 1 }).fetch, [ELEVEN]: fauxElevenLabs().fetch }));
  const viaService = ((u: string, i: RequestInit) => worker.fetch(new Request(u, i), env)) as unknown as typeof fetch;
  const post = (c: string, corps: unknown) => viaService(`http://service${c}`, { method: "POST", body: JSON.stringify(corps), headers: { "content-type": "application/json" } });
  await post("/v1/connexion", { email: "web@exemple.fr" });
  const jeton = /jeton=([0-9a-f]{64})/.exec((db.sqlite.query("SELECT corps FROM mails ORDER BY id DESC LIMIT 1").get() as { corps: string }).corps)![1];
  const { session } = await (await post("/v1/connexion/verifier", { jeton })).json() as { session: string };
  await crediter(db, "web@exemple.fr", credits, "depart");
  const client = clientMediasService({ url: "http://service", jeton: session, fetch: viaService, pause: async () => {} });
  const s = stockageMemoire();
  const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
  await s.ecrire("film", "projet.json", JSON.stringify({ sansSite: true, langue: "fr" }));
  await s.ecrire("film", "storyboard.json", JSON.stringify({ da, format: "9:16", scenes: [
    { type: "accroche", duree: 3, lignes: ["Un atelier en ville."], voix: { texte: "Un atelier en ville, ouvert à tous." } },
    { type: "image", duree: 3, image: "images/vide.png", titre: "L'atelier", legende: "Des machines partagées" },
    { type: "video", duree: 5, fichier: "videos/vide.mp4", titre: "Des mains qui travaillent le bois" },
    { type: "fin", duree: 4, marque: "Atelier", phrase: "Venez fabriquer.", cta: "atelier.fr" },
  ] }));
  await s.ecrire("film", "images/vide.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  await s.ecrire("film", "videos/vide.mp4", new Uint8Array([0, 0, 0, 0]));
  const appels = () => db.sqlite.query("SELECT route, etat, credits, cout_usd FROM appels ORDER BY rowid").all() as { route: string; etat: string; credits: number; cout_usd: number }[];
  return { db, s, client, session, viaService, appels };
}

describe("empreintes du studio web identiques à celles du Mac", () => {
  test("musique et médias : même fichier pour la même demande", async () => {
    expect(await empreinteMusiqueWeb(24.5, " Calme ", "un prompt")).toBe(empreinteMusique(24.5, " Calme ", "un prompt"));
    expect(await empreinteMediaWeb("plan", "des vagues", "9:16", 5)).toBe(empreinteMedia("plan", "des vagues", "9:16", 5));
  });
});

describe("un film du studio web, tout par le service", () => {
  test("voix, musique, images et plan ; coûts justes dans couts.json et dans D1 ; candidat choisi par l'API web", async () => {
    const p = await preparer();
    // Voix ElevenLabs (route du lot W6), coût noté dans le projet
    const v = await voixDuProjet(p.s, "film", { synthese: () => syntheseService("http://service", p.session, "elevenlabs", p.viaService), versWav, reglage: { moteur: "elevenlabs", voix: "faux-thomas-01" } });
    expect(v.synthetisees).toBe(1);
    // Musique : 1 crédit annoncé, puis posée (coupée à la durée du film, coupes recalées)
    expect(await musiqueAFaireProjet(p.s, "film", { humeur: "chaleureuse" })).toEqual({ credits: 1 });
    const m = await poserMusiqueProjet(p.s, "film", { humeur: "chaleureuse" }, { client: p.client, couper, pcm });
    expect(m.credit).toBe("Musique générée par Lyria (Google)");
    const wav = new Uint8Array(await (await p.s.lire("film", m.chemin))!.arrayBuffer());
    const sb = await lireJson<{ scenes: { duree: number }[]; musique: { chemin: string } }>(p.s, "film", "storyboard.json");
    expect(sb!.musique.chemin).toBe(m.chemin);
    expect(dureeWav(wav)).toBeCloseTo(sb!.scenes.reduce((t, x) => t + x.duree, 0) - 3 * (12 / 30), 0);
    expect(await musiqueAFaireProjet(p.s, "film", { humeur: "chaleureuse" })).toEqual({ credits: 0 });
    // Images de la scène 2 (3 candidats), plan de la scène 3 (un candidat)
    const im = await genererPourSceneProjet(p.s, "film", 1, "image", { client: p.client });
    expect(im.fichiers).toHaveLength(3);
    const pl = await genererPourSceneProjet(p.s, "film", 2, "plan", { client: p.client, n: 1 });
    expect(pl.fichiers).toHaveLength(1);
    expect(new TextDecoder().decode(new Uint8Array(await (await p.s.lire("film", pl.fichiers[0]))!.arrayBuffer()).subarray(4, 8))).toBe("ftyp");
    // Choix par l'API du studio web (service worker) : la scène désigne le candidat
    const api = creerApiWeb(p.s);
    const r = await api(new Request("http://studio/api/films/film/scenes/2/choisir", { method: "POST", body: JSON.stringify({ chemin: im.fichiers[1] }) }));
    expect(r!.status).toBe(200);
    expect((await lireJson<{ scenes: { image?: string }[] }>(p.s, "film", "storyboard.json"))!.scenes[1].image).toBe(im.fichiers[1]);
    const refus = await api(new Request("http://studio/api/films/film/scenes/2/choisir", { method: "POST", body: JSON.stringify({ chemin: "../ailleurs.jpg" }) }));
    expect(refus!.status).toBe(400);
    // Détail du projet : candidats listés, dépense d'images pour le plafond
    const d = await detailProjet(p.s, "film") as unknown as { generes: Record<string, { fichiers: string[] }>; coutImages: number; coutTotal: Record<string, number> };
    expect(d.generes["1"].fichiers).toEqual(im.fichiers);
    expect(d.generes["2"].fichiers).toEqual(pl.fichiers);
    expect(d.coutImages).toBeCloseTo((0.1008 + 0.09) * 0.92, 6);

    // couts.json du projet
    const c = (await lireCoutsProjet(p.s, "film")).postes;
    expect(c.map((l) => [l.poste, l.fournisseur, Math.round(l.cout * 1e6) / 1e6, l.devise])).toEqual([
      ["voix", "service:eleven_multilingual_v2", coutVoixUsd("Un atelier en ville, ouvert à tous."), "USD"],
      ["musique", "service:lyria-3-clip-preview", 0.04, "USD"],
      ["images", "service:gemini-nano-banana-3", Math.round(0.1008 * 0.92 * 1e6) / 1e6, "EUR"],
      ["images", "service:bytedance/seedance-1-lite", Math.round(0.09 * 0.92 * 1e6) / 1e6, "EUR"],
    ]);
    // D1 : mêmes coûts en dollars, un débit par génération
    expect(p.appels()).toEqual([
      { route: "voix", etat: "fait", credits: 1, cout_usd: coutVoixUsd("Un atelier en ville, ouvert à tous.") },
      { route: "musique", etat: "fait", credits: 1, cout_usd: 0.04 },
      { route: "images", etat: "fait", credits: 1, cout_usd: 0.1008 },
      { route: "plans", etat: "fait", credits: 2, cout_usd: 0.09 },
    ]);
    const compte = await ouvrirCompte(p.db, "web@exemple.fr");
    expect(compte.solde).toBe(30 - 5);
    expect(await sommeMouvements(p.db, compte.id)).toBe(25);
  }, 120_000);

  test("plafond de 0,50 € par film : refus avant l'appel, rien débité", async () => {
    const p = await preparer();
    await p.s.ecrire("film", "couts.json", JSON.stringify({ postes: [{ date: "2026-12-09", quoi: "déjà", poste: "images", fournisseur: "x", cout: 0.45, devise: "EUR" }] }));
    await expect(genererPourSceneProjet(p.s, "film", 1, "image", { client: p.client })).rejects.toThrow(/plafond de 0.5 EUR/);
    expect(p.appels()).toHaveLength(0);
  });

  test("plafond de 0,25 $ de musique par film : refus avant l'appel", async () => {
    const p = await preparer();
    await p.s.ecrire("film", "couts.json", JSON.stringify({ postes: [{ date: "2026-12-09", quoi: "déjà", poste: "musique", fournisseur: "x", cout: 0.24, devise: "USD" }] }));
    // Voix déjà faites (fichier posé) : seule la musique est demandée.
    const sb = await lireJson<{ scenes: Record<string, unknown>[] }>(p.s, "film", "storyboard.json");
    sb!.scenes[0].voix = { texte: "x", fichier: "voix/x.wav", duree: 1 };
    await p.s.ecrire("film", "voix/x.wav", encoderWav(new Float32Array(48000), 48000));
    await p.s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    await expect(poserMusiqueProjet(p.s, "film", { humeur: "calme" }, { client: p.client, couper, pcm })).rejects.toThrow(/plafond de 0.25 USD/);
    expect(p.appels()).toHaveLength(0);
  });

  test("voix pas encore faites : musique refusée avec un message clair", async () => {
    const p = await preparer();
    await expect(poserMusiqueProjet(p.s, "film", { humeur: "calme" }, { client: p.client, couper, pcm })).rejects.toThrow(/voix/);
  });
});
