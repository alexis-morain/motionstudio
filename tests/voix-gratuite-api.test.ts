// Lot 0.6 : voix gratuite dans le studio local (app de bureau) : voix par défaut de la plateforme, voix à dire, dépôt des
// voix synthétisées dans la fenêtre, modèles servis (dossier local, téléchargés vérifiés au besoin).
import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerApi } from "../src/serveur/api";
import { cleVoix, voixADire, voixDuFilm } from "../src/voix/voix";
import { voixParDefaut } from "../src/voix/gratuite";
import { encoderWav } from "../src/son/wav";
import { appliquerLexique, lexiqueParDefaut } from "../src/voix/prononciation";
import { empreinteSha256, MODELES_PIPER } from "../src/voix/piper-modeles";
import { assurerModele } from "../src/voix/modeles-locaux";

const JETON = "jeton-de-test-0123456789";
let racine: string;
let modeles: string;
let lances: string[][];
let api: (r: Request) => Promise<Response>;
const req = (chemin: string, init: RequestInit = {}) => api(new Request(`http://localhost${chemin}`, { ...init, headers: { ...(init.headers as Record<string, string> ?? {}), "x-ms-jeton": JETON } }));
const json = (methode: string, corps: unknown): RequestInit => ({ method: methode, headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

const TEXTE = "Plus de 600 outils SaaS pour les freelances.";
const storyboard = {
  da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
  voixOff: { moteur: "gratuite", voix: "defaut" },
  scenes: [{ type: "accroche", duree: 3, lignes: ["Une accroche."], voix: { texte: TEXTE } }, { type: "fin", duree: 4.6, marque: "M", phrase: "Une phrase courte.", cta: "m.fr" }],
};

beforeEach(() => {
  racine = mkdtempSync(join(tmpdir(), "studio-gratuite-"));
  modeles = mkdtempSync(join(tmpdir(), "modeles-voix-"));
  lances = [];
  api = creerApi({ racine, jeton: JETON, modelesVoix: [modeles], lancer: (args) => { lances.push(args); } });
  mkdirSync(join(racine, "demo"));
  writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify(storyboard));
  writeFileSync(join(racine, "demo", "etude.json"), JSON.stringify({ url: "https://demo.fr", titre: "Démo" }));
});

describe("liste des voix", () => {
  test("la voix gratuite est choisissable et la voix par défaut vient de la plateforme", async () => {
    const v = await (await req("/api/voix")).json();
    expect(v.gratuite).toBe(true);
    expect(v.defaut).toEqual(voixParDefaut());
  });
});

describe("voix à dire", () => {
  test("clé et texte dit (lexique appliqué) de chaque scène parlée, comme voixDuFilm", async () => {
    const r = await (await req("/api/films/demo/voix-a-dire")).json();
    const dit = appliquerLexique(TEXTE, lexiqueParDefaut());
    expect(dit).not.toBe(TEXTE); // « SaaS » et « freelances » corrigés pour la voix
    expect(r).toEqual({ langue: "fr", voix: [{ cle: cleVoix("gratuite", "defaut", dit), dit, present: false }] });
  });
  test("une voix déjà déposée est marquée présente", async () => {
    const { voix } = await (await req("/api/films/demo/voix-a-dire")).json();
    mkdirSync(join(racine, "demo", "voix"));
    writeFileSync(join(racine, "demo", "voix", `${voix[0].cle}.wav`), encoderWav(new Float32Array(480), 48000));
    expect((await (await req("/api/films/demo/voix-a-dire")).json()).voix[0].present).toBe(true);
  });
  test("film inconnu : 404", async () => {
    expect((await req("/api/films/absent/voix-a-dire")).status).toBe(404);
  });
});

describe("dépôt d'une voix synthétisée dans la fenêtre", () => {
  const wav = () => encoderWav(Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 10) * 0.3), 48000);
  const put = (nom: string, corps: BodyInit, type = "audio/wav") => req(`/api/films/demo/voix/${nom}`, { method: "PUT", headers: { "content-type": type }, body: corps });
  test("un WAV est rangé sous voix/<clé>.wav", async () => {
    expect((await put("0123456789ab.wav", wav())).status).toBe(201);
    expect(readFileSync(join(racine, "demo", "voix", "0123456789ab.wav")).length).toBe(wav().length);
  });
  test("nom hors forme, corps qui n'est pas un WAV, film inconnu : refusés", async () => {
    expect((await put("pas-une-cle.wav", wav())).status).toBe(400);
    expect((await put("0123456789ab.mp3", wav())).status).toBe(400);
    expect((await put("0123456789ab.wav", "pas du son")).status).toBe(400);
    expect((await req("/api/films/absent/voix/0123456789ab.wav", { method: "PUT", headers: { "content-type": "audio/wav" }, body: wav() })).status).toBe(404);
    expect(existsSync(join(racine, "demo", "voix", "0123456789ab.wav"))).toBe(false);
  });
  test("le travail « voix » accepte la voix gratuite", async () => {
    expect((await req("/api/films/demo/voix", json("POST", { voixOff: { moteur: "gratuite", voix: "defaut" } }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["voix", join(racine, "demo"), "--voix", "gratuite:defaut"]);
  });
  test("voixDuFilm relit les fichiers déposés sans les resynthétiser (durée lue, storyboard daté)", async () => {
    const d = join(racine, "demo");
    const { voix } = await voixADire(d);
    mkdirSync(join(d, "voix"), { recursive: true });
    writeFileSync(join(d, "voix", `${voix[0].cle}.wav`), encoderWav(new Float32Array(48000 * 2), 48000));
    const { film, synthetisees } = await voixDuFilm(d);
    expect(synthetisees).toBe(0);
    expect(film.scenes[0].voix?.fichier).toBe(`voix/${voix[0].cle}.wav`);
    expect(film.scenes[0].voix?.duree).toBeCloseTo(2, 1);
  });
  test("sans fichier déposé, voixDuFilm dit où la voix gratuite se synthétise", async () => {
    await expect(voixDuFilm(join(racine, "demo"))).rejects.toThrow(/fenêtre du studio/);
  });
});

describe("modèles servis par le studio local", () => {
  const nom = "fr_FR-siwis-medium.onnx.json";
  test("fichier du manifeste présent : servi (plages comprises), sans jeton", async () => {
    writeFileSync(join(modeles, nom), "0123456789");
    const r = await api(new Request(`http://localhost/voix/${nom}`));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("0123456789");
    const p = await api(new Request(`http://localhost/voix/${nom}`, { headers: { range: "bytes=2-4" } }));
    expect(p.status).toBe(206);
    expect(await p.text()).toBe("234");
  });
  test("hors manifeste, ou absent partout : refusé", async () => {
    writeFileSync(join(modeles, "autre.onnx"), "x");
    expect((await api(new Request("http://localhost/voix/autre.onnx"))).status).toBe(404);
    expect((await api(new Request(`http://localhost/voix/${nom}`))).status).toBe(404);
  });
});

describe("assurerModele : téléchargement vérifié", () => {
  const contenu = new TextEncoder().encode("contenu du modèle");
  test("téléchargé depuis la source, vérifié, rangé ; une seconde demande ne retélécharge pas", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "voix-dl-"));
    const f = { nom: "x.onnx", octets: contenu.length, sha256: await empreinteSha256(contenu) };
    let appels = 0;
    const faux = (async (u: string | URL | Request) => { appels++; expect(String(u)).toBe("https://s.exemple/v1/voix-modeles/x.onnx"); return new Response(contenu); }) as typeof fetch;
    const chemin = await assurerModele(dossier, f, "https://s.exemple/v1/voix-modeles", faux);
    expect(readFileSync(chemin)).toEqual(Buffer.from(contenu));
    await assurerModele(dossier, f, "https://s.exemple/v1/voix-modeles", faux);
    expect(appels).toBe(1);
  });
  test("contenu altéré : refusé et rien de rangé", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "voix-dl-"));
    const f = { nom: "x.onnx", octets: contenu.length, sha256: await empreinteSha256(contenu) };
    const faux = (async () => new Response(new TextEncoder().encode("contenu du modèlE"))) as unknown as typeof fetch;
    await expect(assurerModele(dossier, f, "https://s.exemple/v", faux)).rejects.toThrow(/empreinte/);
    expect(existsSync(join(dossier, "x.onnx"))).toBe(false);
  });
  test("sans source ni fichier : message clair", async () => {
    const f = Object.values(MODELES_PIPER)[0].fichiers[0];
    await expect(assurerModele(mkdtempSync(join(tmpdir(), "voix-dl-")), f, null)).rejects.toThrow(/source/);
  });
  test("une copie locale abîmée est retéléchargée", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "voix-dl-"));
    const f = { nom: "x.onnx", octets: contenu.length, sha256: await empreinteSha256(contenu) };
    writeFileSync(join(dossier, "x.onnx"), "abîmé");
    const chemin = await assurerModele(dossier, f, "https://s.exemple/v", (async () => new Response(contenu)) as unknown as typeof fetch);
    expect(readFileSync(chemin)).toEqual(Buffer.from(contenu));
  });
});
