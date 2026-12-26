import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerApi } from "../src/serveur/api";
import { preparerFilm } from "../src/rendu/preparer";
import { empreinteFilm } from "../src/rendu/lint";

let racine: string;
let lances: string[][];
let api: (r: Request) => Promise<Response>;
// Jeton de l'API (lot 0.4) : tiré à chaque lancement du studio, posé dans sa page, exigé sur /api.
const JETON = "jeton-de-test-0123456789";
const avecJeton = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...(init.headers as Record<string, string> ?? {}), "x-ms-jeton": JETON } });
const req = (chemin: string, init?: RequestInit) => api(new Request(`http://localhost${chemin}`, avecJeton(init)));
const json = (methode: string, corps: unknown): RequestInit => ({ method: methode, headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

const storyboard = {
  da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
  scenes: [{ type: "fin", duree: 6, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" }],
};

beforeEach(() => {
  racine = mkdtempSync(join(tmpdir(), "studio-"));
  lances = [];
  api = creerApi({ racine, jeton: JETON, lancer: (args) => { lances.push(args); } });
  mkdirSync(join(racine, "demo"));
  writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify(storyboard));
  writeFileSync(join(racine, "demo", "etude.json"), JSON.stringify({ url: "https://demo.fr", titre: "Démo" }));
  writeFileSync(join(racine, "secret.txt"), "non");
});

describe("contrôle de mise en page dans le studio", () => {
  const defaut = { regle: "hors-cadre", texte: "Trop long", cote: "droite", depassement: 40 };
  const poserLint = (f: unknown) => {
    const { film } = preparerFilm(f);
    writeFileSync(join(racine, "demo", "lint.json"), JSON.stringify({ date: "x", format: "16:9", empreinte: empreinteFilm(film), scenes: [{ scene: 1, image: 135, defauts: [defaut] }] }));
  };

  test("GET rend le dernier contrôle, à jour tant que le storyboard n'a pas changé", async () => {
    expect(await (await req("/api/films/demo/lint")).json()).toBeNull();
    poserLint(storyboard);
    const r = await (await req("/api/films/demo/lint")).json();
    expect(r).toMatchObject({ aJour: true, scenes: [{ scene: 1, defauts: [defaut] }], messages: [expect.stringContaining("scène 1")] });
    await req("/api/films/demo/storyboard", json("PUT", { ...storyboard, scenes: [{ ...storyboard.scenes[0], phrase: "Une autre phrase." }] }));
    expect((await (await req("/api/films/demo/lint")).json()).aJour).toBe(false);
  });

  test("le détail du film porte le contrôle", async () => {
    poserLint(storyboard);
    expect((await (await req("/api/films/demo")).json()).lint).toMatchObject({ aJour: true });
  });

  test("POST lance le contrôle en arrière-plan, comme un rendu (un seul à la fois)", async () => {
    expect((await req("/api/films/demo/lint", json("POST", {}))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["lint", join(racine, "demo")]);
    expect((await req("/api/films/demo/rendu", json("POST", {}))).status).toBe(409);
  });
});

describe("API du studio", () => {
  test("liste les films avec leur état, sans les dossiers qui n'en sont pas", async () => {
    mkdirSync(join(racine, "apercus"));
    const r = await (await req("/api/films")).json();
    expect(r).toEqual([expect.objectContaining({ nom: "demo", titre: "Démo", url: "https://demo.fr", etat: "storyboard" })]);
  });

  test("crée un film : nom tiré de l'URL, travail lancé en arrière-plan", async () => {
    const r = await req("/api/films", json("POST", { url: "https://www.exemple.fr/page", brief: "CTA : appeler" }));
    expect(r.status).toBe(202);
    expect((await r.json()).nom).toBe("exemple-fr-page");
    expect(lances[0]).toEqual(["film", "https://www.exemple.fr/page", join(racine, "exemple-fr-page"), "--brief", "CTA : appeler"]);
  });

  test("refuse une URL invalide ou un nom fantaisiste", async () => {
    expect((await req("/api/films", json("POST", { url: "exemple.fr" }))).status).toBe(400);
    expect((await req("/api/films", json("POST", { url: "https://a.fr", nom: "../x" }))).status).toBe(400);
  });

  test("enregistre un storyboard valide, allonge les scènes trop courtes", async () => {
    const r = await req("/api/films/demo/storyboard", json("PUT", { ...storyboard, scenes: [{ ...storyboard.scenes[0], duree: 2.5 }] }));
    expect(r.status).toBe(200);
    const corps = await r.json();
    expect(corps.film.scenes[0].duree).toBeGreaterThan(2.5);
    expect(corps.ajustements.length).toBe(1);
  });

  test("refuse un storyboard invalide avec un message lisible", async () => {
    const r = await req("/api/films/demo/storyboard", json("PUT", { ...storyboard, da: { ...storyboard.da, fond: "bleu" } }));
    expect(r.status).toBe(400);
    expect((await r.json()).erreur).toContain("da.fond");
  });

  test("lance le rendu avec musique et format, et refuse un second rendu simultané", async () => {
    expect((await req("/api/films/demo/rendu", json("POST", { musique: "wallpaper", format: "4:5" }))).status).toBe(202);
    expect(lances[0]).toEqual(["rendre", join(racine, "demo"), "--musique", "wallpaper", "--format", "4:5"]);
    expect((await req("/api/films/demo/rendu", json("POST", {}))).status).toBe(409);
  });

  test("sert les fichiers d'un film, jamais en dehors", async () => {
    expect((await req("/media/demo/storyboard.json")).status).toBe(200);
    expect((await req("/media/demo/..%2Fsecret.txt")).status).toBe(403);
    expect((await req("/media/demo/../secret.txt")).status).not.toBe(200);
    expect((await req("/media/inconnu/x.png")).status).toBe(404);
  });

  test("film inconnu : 404", async () => {
    expect((await req("/api/films/inconnu")).status).toBe(404);
  });
});

describe("API v3", () => {
  test("création avec réglages : projet.json écrit, options passées à la CLI", async () => {
    const r = await req("/api/films", json("POST", { url: "https://a.fr", modele: "social", format: "9:16", maquettes: "3d", voixOff: { moteur: "mac", voix: "Thomas" } }));
    expect(r.status).toBe(202);
    const projet = JSON.parse(await Bun.file(join(racine, "a-fr", "projet.json")).text());
    expect(projet).toMatchObject({ url: "https://a.fr", modele: "social", format: "9:16", maquettes: "3d", voixOff: { moteur: "mac", voix: "Thomas" } });
    expect(lances[0]).toEqual(["film", "https://a.fr", join(racine, "a-fr")]);
  });

  test("création sans site : étude minimale tout de suite, pas de travail lancé", async () => {
    const r = await req("/api/films", json("POST", { sansSite: true, nom: "portes-ouvertes", brief: "Portes ouvertes le 12 mars" }));
    expect(r.status).toBe(201);
    expect(lances).toHaveLength(0);
    const d = await (await req("/api/films/portes-ouvertes")).json();
    expect(d.etude.captures).toBeNull();
  });

  test("refuse un modèle ou un format inconnu", async () => {
    expect((await req("/api/films", json("POST", { url: "https://a.fr", modele: "opera" }))).status).toBe(400);
    expect((await req("/api/films", json("POST", { url: "https://a.fr", format: "3:2" }))).status).toBe(400);
  });

  test("envoi d'une image : rangée dans images/ et ajoutée à l'étude", async () => {
    const f = new FormData();
    f.append("fichier", new File([new Uint8Array([137, 80, 78, 71])], "Photo Chantier.PNG", { type: "image/png" }));
    f.append("type", "image");
    const r = await req("/api/films/demo/fichiers", { method: "POST", body: f });
    expect(r.status).toBe(201);
    const { chemin } = await r.json();
    expect(chemin).toMatch(/^images\/photo-chantier-\d+\.png$/);
    const d = await (await req("/api/films/demo")).json();
    expect(d.etude.images.map((i: { image: string }) => i.image)).toContain(chemin);
  });

  test("dupliquer puis mettre à la corbeille", async () => {
    const r = await req("/api/films/demo/dupliquer", json("POST", {}));
    expect(r.status).toBe(201);
    const { nom } = await r.json();
    expect(nom).toBe("demo-copie");
    expect((await req(`/api/films/${nom}`)).status).toBe(200);
    expect((await req(`/api/films/${nom}`, { method: "DELETE" })).status).toBe(200);
    expect((await req(`/api/films/${nom}`)).status).toBe(404);
  });

  test("synthèse des voix lancée en arrière-plan", async () => {
    expect((await req("/api/films/demo/voix", json("POST", { voixOff: { moteur: "mac", voix: "Flo" } }))).status).toBe(202);
    expect(lances[0]).toEqual(["voix", join(racine, "demo"), "--voix", "mac:Flo"]);
  });

  test("modèles disponibles", async () => {
    const m = await (await req("/api/modeles")).json();
    expect(Object.keys(m)).toContain("social");
  });
});

describe("sûreté de l'API", () => {
  test("sans le jeton du lancement, ou avec un autre, l'API refuse (401) ; les médias restent servis", async () => {
    expect((await api(new Request("http://localhost/api/films"))).status).toBe(401);
    expect((await api(new Request("http://localhost/api/films", { headers: { "x-ms-jeton": "autre" } }))).status).toBe(401);
    expect((await api(new Request("http://localhost/api/films", { method: "DELETE" }))).status).toBe(401);
    expect((await req("/api/films")).status).toBe(200);
    writeFileSync(join(racine, "demo", "vignette.jpg"), "x");
    expect((await api(new Request("http://localhost/media/demo/vignette.jpg"))).status).toBe(200);
  });

  test("un jeton trop court est refusé à la création de l'API", () => {
    expect(() => creerApi({ racine, jeton: "court", lancer: () => undefined })).toThrow(/jeton/);
  });

  test("la page du studio porte le jeton ; la page du cadre des scènes libres ne le porte pas et n'a ni origine ni connexion", async () => {
    const ui = mkdtempSync(join(tmpdir(), "ui-"));
    writeFileSync(join(ui, "index.html"), "<!doctype html><html><head><title>Studio</title></head><body></body></html>");
    api = creerApi({ racine, ui, jeton: JETON, lancer: () => undefined });
    const page = await (await api(new Request("http://localhost:4317/"))).text();
    expect(page).toContain(`<meta name="ms-jeton" content="${JETON}">`);
    const r = await api(new Request("http://localhost:4317/bac-a-sable/"));
    expect(r.status).toBe(200);
    const csp = r.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src http://localhost:4317/bac-a-sable/scene.js");
    expect(csp).toMatch(/sandbox allow-scripts$/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    const texte = await r.text();
    expect(texte).not.toContain(JETON);
    expect(texte).toContain('<script src="/bac-a-sable/scene.js"></script>');
  });

  test("une origine mal formée est refusée (403), pas une erreur du serveur", async () => {
    for (const origin of ["::garbage", "http://", "pas une adresse"]) {
      expect((await api(new Request("http://localhost/api/films", avecJeton({ headers: { origin } })))).status, origin).toBe(403);
    }
  });

  test("une requête du cadre (origine « null ») est refusée même avec le jeton", async () => {
    expect((await api(new Request("http://localhost/api/films", avecJeton({ headers: { origin: "null" } })))).status).toBe(403);
  });

  test("refuse une requête venue d'une autre origine ou d'un autre hôte", async () => {
    const r = await api(new Request("http://localhost/api/films", { method: "POST", headers: { "content-type": "application/json", origin: "http://evil.example" }, body: JSON.stringify({ url: "https://a.fr" }) }));
    expect(r.status).toBe(403);
    const r2 = await api(new Request("http://evil.example/api/films"));
    expect(r2.status).toBe(403);
  });

  test("accepte l'origine du studio lui-même", async () => {
    const r = await api(new Request("http://localhost:4317/api/films", avecJeton({ headers: { origin: "http://localhost:4317" } })));
    expect(r.status).toBe(200);
  });

  test("exige du JSON pour les écritures JSON (pas de POST « simple » depuis un formulaire)", async () => {
    const r = await api(new Request("http://localhost/api/films", avecJeton({ method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ url: "https://a.fr" }) })));
    expect(r.status).toBe(415);
  });

  test("ne sert pas un lien symbolique qui sort du dossier du film", async () => {
    const { symlinkSync } = await import("node:fs");
    symlinkSync(join(racine, "secret.txt"), join(racine, "demo", "lien.txt"));
    expect((await req("/media/demo/lien.txt")).status).toBe(403);
  });

  test("refuse un storyboard qui désigne un fichier absent ou hors du dossier", async () => {
    const avecImage = (image: string) => ({ ...storyboard, scenes: [{ type: "image", duree: 4, image, titre: "T" }, storyboard.scenes[0]] });
    const r1 = await req("/api/films/demo/storyboard", json("PUT", avecImage("images/absente.jpg")));
    expect(r1.status).toBe(400);
    expect((await r1.json()).erreur).toContain("images/absente.jpg");
    const r2 = await req("/api/films/demo/storyboard", json("PUT", avecImage("../../../../etc/hosts")));
    expect(r2.status).toBe(400);
  });
});

describe("scènes libres dans le studio (lot 1.4)", () => {
  const fin = storyboard.scenes[0];
  const libre = { type: "libre", duree: 5, intention: "Une barre de recherche où l'on tape facturation", props: { mot: "facturation" } };

  test("une scène libre pas encore écrite peut s'enregistrer ; le code n'est jamais écrit dans le storyboard", async () => {
    const r = await req("/api/films/demo/storyboard", json("PUT", { ...storyboard, scenes: [libre, fin] }));
    expect(r.status).toBe(200);
    const r2 = await req("/api/films/demo/storyboard", json("PUT", { ...storyboard, scenes: [{ ...libre, code: "volé" }, fin] }));
    expect(r2.status).toBe(200);
    const ecrit = JSON.parse(await Bun.file(join(racine, "demo", "storyboard.json")).text());
    expect(ecrit.scenes[0].code).toBeUndefined();
  });

  test("le détail du film donne le code de chaque scène libre écrite", async () => {
    mkdirSync(join(racine, "demo", "libres"));
    writeFileSync(join(racine, "demo", "libres", "01-barre.tsx"), "export default () => null;\n");
    writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify({ ...storyboard, scenes: [{ ...libre, fichier: "libres/01-barre.tsx" }, fin] }));
    const d = await (await req("/api/films/demo")).json();
    expect(d.codes).toEqual({ "libres/01-barre.tsx": "export default () => null;\n" });
  });

  test("écrire une scène libre : lancé en arrière-plan, comme un rendu (un seul à la fois)", async () => {
    const r = await req("/api/films/demo/scenes/1/libre", json("POST", { intention: "Une barre de recherche où l'on tape facturation", inserer: true }));
    expect(r.status).toBe(202);
    expect(lances.at(-1)).toEqual(["libre", join(racine, "demo"), "1", "Une barre de recherche où l'on tape facturation", "--inserer"]);
    expect((await req("/api/films/demo/rendu", json("POST", {}))).status).toBe(409);
  });

  test("refuse une intention trop courte ou une position hors du film", async () => {
    expect((await req("/api/films/demo/scenes/1/libre", json("POST", { intention: "court" }))).status).toBe(400);
    expect((await req("/api/films/demo/scenes/9/libre", json("POST", { intention: "Une intention assez longue" }))).status).toBe(400);
  });
});

describe("bibliothèque dans le studio (lot 1.5)", () => {
  test("garder une scène libre écrite lance l'ajout ; une autre scène est refusée", async () => {
    writeFileSync(join(racine, "demo", "storyboard.json"), JSON.stringify({ ...storyboard, scenes: [{ type: "libre", duree: 5, intention: "Une scène de recherche", fichier: "libres/01-x.tsx", props: {} }, storyboard.scenes[0]] }));
    expect((await req("/api/films/demo/scenes/1/bibliotheque", json("POST", {}))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["bibliotheque", "ajouter", join(racine, "demo"), "1"]);
  });
  test("refuse une scène gabarit", async () => {
    expect((await req("/api/films/demo/scenes/1/bibliotheque", json("POST", {}))).status).toBe(400);
  });
});

describe("qualité d'export (lot 2.1)", () => {
  test("le rendu passe la qualité à la CLI ; une qualité inconnue est refusée", async () => {
    expect((await req("/api/films/demo/rendu", json("POST", { qualite: "8k" }))).status).toBe(400);
    expect((await req("/api/films/demo/rendu", json("POST", { qualite: "4k", format: "16:9" }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["rendre", join(racine, "demo"), "--format", "16:9", "--qualite", "4k"]);
  });
});

describe("pack de lancement et scène seule (lot C1)", () => {
  test("la scène seule part avec son numéro ; hors du film, refusée ; pack absent : 404", async () => {
    expect((await req("/api/films/demo/scenes/99/exporter", json("POST", {}))).status).toBe(400);
    expect((await req("/api/films/demo/scenes/1/exporter", json("POST", { webm: true }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["exporter", join(racine, "demo"), "--scene", "1", "--webm"]);
    expect((await req("/api/films/demo/pack")).status).toBe(404);
  });
});

describe("durée au choix (lot 2.2)", () => {
  test("la durée choisie est écrite dans projet.json ; hors bornes, refusée", async () => {
    expect((await req("/api/films", json("POST", { sansSite: true, titre: "Court", duree: 10 }))).status).toBe(400);
    const r = await req("/api/films", json("POST", { sansSite: true, titre: "Portes ouvertes", duree: 45 }));
    expect(r.status).toBe(201);
    const { nom } = await r.json();
    expect(JSON.parse(await Bun.file(join(racine, nom, "projet.json")).text()).duree).toBe(45);
  });
});

describe("modifier en le demandant (lot 3.1)", () => {
  test("la demande part en arrière-plan ; une demande globale est renvoyée vers les réglages", async () => {
    expect((await req("/api/films/demo/scenes/1/demande", json("POST", { texte: "passe le film en 9:16" }))).status).toBe(400);
    expect((await req("/api/films/inconnu-xyz/directions", json("POST", {}))).status).toBe(404);
    expect((await req("/api/films/demo/scenes/99/variantes", json("POST", {}))).status).toBe(400);
    expect((await req("/api/films/demo/scenes/1/demande", json("POST", { texte: "titre plus court" }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["demande", join(racine, "demo"), "1", "titre plus court"]);
  });
  test("annuler sans historique : refus clair", async () => {
    const r = await req("/api/films/demo/annuler", json("POST", {}));
    expect(r.status).toBe(400);
    expect((await r.json()).erreur).toContain("rien à annuler");
  });
});

describe("timeline (lot 3.2)", () => {
  test("forme d'onde d'une voix du film ; un chemin hors des voix est refusé", async () => {
    mkdirSync(join(racine, "demo", "voix"));
    Bun.spawnSync(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=1", join(racine, "demo", "voix", "a.wav")]);
    const r = await req("/api/films/demo/forme?f=voix/a.wav&cases=10");
    expect(r.status).toBe(200);
    const c = await r.json();
    expect(c).toHaveLength(10);
    expect(Math.max(...c)).toBeGreaterThan(0.05);
    expect((await req("/api/films/demo/forme?f=../secret.txt")).status).toBe(404);
  });
});

describe("doublage (lot 3.3)", () => {
  test("doubler lance la copie traduite ; langue inconnue refusée", async () => {
    expect((await req("/api/films/demo/doubler", json("POST", { langue: "xx" }))).status).toBe(400);
    const r = await req("/api/films/demo/doubler", json("POST", { langue: "en" }));
    expect(r.status).toBe(202);
    expect((await r.json()).nom).toBe("demo-en");
    expect(lances.at(-1)).toEqual(["doubler", join(racine, "demo"), "en"]);
  });
});

describe("kits de marque (lot 5.1)", () => {
  test("marque depuis un site : suivie jusqu'au bout, échec compris ; un nom déjà pris est refusé avant l'étude", async () => {
    const { ecrireMarque } = await import("../src/marques/marque");
    const marques = mkdtempSync(join(tmpdir(), "ms-marques-"));
    let fin: ((code?: number) => void) | undefined;
    api = creerApi({ racine, marques, jeton: JETON, lancer: (_, f) => { fin = f; } });
    const poster = (slug: string) => req("/api/marques", json("POST", { url: "https://acme.test", slug }));
    const etat = async (slug: string) => (await req(`/api/marques/${slug}/etat`)).json();
    expect((await poster("acme")).status).toBe(202);
    expect(await etat("acme")).toEqual({ enCours: true, ok: null });
    fin!(1);
    expect(await etat("acme")).toEqual({ enCours: false, ok: false });
    expect((await poster("acme")).status).toBe(202);
    fin!(0);
    expect(await etat("acme")).toEqual({ enCours: false, ok: true });
    ecrireMarque("prise", { nom: "Prise", charte: { fond: "#ffffff", texte: "#111111", accent: "#ff5500" } }, marques);
    expect((await poster("prise")).status).toBe(409);
  });
  test("liste des marques, film créé depuis une marque, étude enregistrée comme marque", async () => {
    const { ecrireMarque } = await import("../src/marques/marque");
    const marques = mkdtempSync(join(tmpdir(), "ms-marques-"));
    api = creerApi({ racine, marques, jeton: JETON, lancer: (args) => { lances.push(args); } });
    ecrireMarque("atelier", { nom: "Atelier Bois", charte: { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", logoFond: null }, polices: [], ton: "Chaleureux",
      faits: [], voix: { moteur: "mac", voix: "Thomas" } }, marques);
    expect(await (await req("/api/marques")).json()).toEqual([{ slug: "atelier", nom: "Atelier Bois", accent: "#b5532a", fond: "#f4efe6", ton: "Chaleureux", faits: 0 }]);
    const r = await req("/api/films", json("POST", { marque: "atelier", brief: "Portes ouvertes" }));
    expect(r.status).toBe(201);
    const { nom } = await r.json();
    const projet = JSON.parse(await Bun.file(join(racine, nom, "projet.json")).text());
    expect(projet).toMatchObject({ marque: "atelier", sansSite: false, voixOff: { voix: "Thomas" } });
    expect(JSON.parse(await Bun.file(join(racine, nom, "etude.json")).text()).palette.accent).toBe("#b5532a");
    expect((await req("/api/films", json("POST", { marque: "absente" }))).status).toBe(400);
  });
});

describe("versions et écritures concurrentes (lot 5.5)", () => {
  test("une écriture avec une date périmée est refusée ; avec la bonne date, elle passe", async () => {
    const d = await (await req("/api/films/demo")).json();
    const entete = (date: number) => ({ method: "PUT", headers: { "content-type": "application/json", "x-date-storyboard": String(date) }, body: JSON.stringify(storyboard) });
    expect((await req("/api/films/demo/storyboard", entete(d.dateStoryboard - 5000))).status).toBe(409);
    expect((await req("/api/films/demo/storyboard", entete(d.dateStoryboard))).status).toBe(200);
  });
  test("revenir à une version absente : refus clair", async () => {
    expect((await req("/api/films/demo/versions/3/revenir", json("POST", {}))).status).toBe(400);
  });
});

describe("coque de l'application (lot 5.8)", () => {
  test("bibliothèque : liste complète, validation, mise à la corbeille", async () => {
    const biblio = mkdtempSync(join(tmpdir(), "ms-biblio-api-"));
    mkdirSync(join(biblio, "recherche"));
    writeFileSync(join(biblio, "recherche", "scene.tsx"), "export default () => null;\n");
    writeFileSync(join(biblio, "recherche", "meta.json"), JSON.stringify({ resume: "Une barre de recherche puis des résultats", emplacements: [{ chemin: "titre", type: "texte", max: 40 }], duree: [4, 7], formats: ["16:9"] }));
    api = creerApi({ racine, bibliotheque: biblio, jeton: JETON, lancer: (args) => { lances.push(args); } });
    const l = await (await req("/api/bibliotheque")).json();
    expect(l).toEqual([expect.objectContaining({ slug: "recherche", valide: false, resume: "Une barre de recherche puis des résultats" })]);
    expect((await req("/api/bibliotheque/recherche/valider", json("POST", {}))).status).toBe(200);
    expect((await (await req("/api/bibliotheque")).json())[0].valide).toBe(true);
    expect((await req("/api/bibliotheque/recherche/supprimer", json("POST", {}))).status).toBe(200);
    expect(await (await req("/api/bibliotheque")).json()).toEqual([]);
  });

  test("marque : fiche complète et modification du ton et des faits", async () => {
    const { ecrireMarque } = await import("../src/marques/marque");
    const marques = mkdtempSync(join(tmpdir(), "ms-marques-"));
    api = creerApi({ racine, marques, jeton: JETON, lancer: (args) => { lances.push(args); } });
    ecrireMarque("atelier", { nom: "Atelier Bois", charte: { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", logoFond: null }, polices: [], faits: [] }, marques);
    expect((await (await req("/api/marques/atelier")).json()).nom).toBe("Atelier Bois");
    const r = await req("/api/marques/atelier", json("PUT", { ton: "Chaleureux", faits: [{ texte: "Depuis 2004", source: "Alexis", date: "2026-12-07" }] }));
    expect(r.status).toBe(200);
    expect((await (await req("/api/marques/atelier")).json())).toMatchObject({ ton: "Chaleureux", faits: [{ texte: "Depuis 2004" }] });
    expect((await req("/api/marques", json("POST", { url: "https://atelier.fr", slug: "atelier-2" }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["marque", "site", "https://atelier.fr", "atelier-2"]);
  });

  test("médias de tous les films, réglages et coûts", async () => {
    mkdirSync(join(racine, "demo", "videos"));
    writeFileSync(join(racine, "demo", "videos", "visite.mp4"), "x");
    writeFileSync(join(racine, "demo", "couts.json"), JSON.stringify({ postes: [{ date: "2026-12-07T10:00:00Z", quoi: "musique", poste: "musique", fournisseur: "lyria", cout: 0.04, devise: "USD" }] }));
    expect(await (await req("/api/medias")).json()).toMatchObject({ fichiers: [{ film: "demo", type: "enregistrement", chemin: "videos/visite.mp4" }] });
    const c = await (await req("/api/couts")).json();
    expect(c.films).toEqual([{ film: "demo", total: { USD: 0.04 } }]);
    expect(c.mois).toEqual([{ mois: "2026-12", total: { USD: 0.04 } }]);
    const g = await (await req("/api/reglages")).json();
    expect(g.plafonds.musique.max).toBe(0.25);
    expect(Object.keys(g.outils)).toEqual(expect.arrayContaining(["claude", "treg", "ffmpeg", "whisper"]));
  });
});

describe("export et import d'un projet en zip (lot W3, stockage sur le disque)", () => {
  test("le studio local exporte puis réimporte par la même couche que le studio web", async () => {
    const r = await req("/api/films/demo/exporter");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/zip");
    const zip = await r.blob();
    const imp = await req("/api/films/importer?nom=demo.zip", { method: "POST", body: zip, headers: { "content-type": "application/zip" } });
    expect(imp.status).toBe(201);
    expect((await imp.json()).nom).toBe("demo-2");
    const d = await (await req("/api/films/demo-2")).json();
    expect(d.titre).toBe("Démo");
    expect((await req("/api/films/importer?nom=x", { method: "POST", body: "pas un zip", headers: { "content-type": "application/zip" } })).status).toBe(400);
  });
});

describe("qualité maximale (HTML-in-canvas, décision d'Alexis du 8/12)", () => {
  test("cochée : rendu par le moteur web avec la capture HTML-in-canvas ; sinon, moteur serveur comme avant", async () => {
    expect((await req("/api/films/demo/rendu", json("POST", { format: "16:9", qualiteMaximale: true }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["rendre", join(racine, "demo"), "--format", "16:9", "--moteur", "web", "--html-in-canvas"]);
  });
  test("par défaut : jamais", async () => {
    expect((await req("/api/films/demo/rendu", json("POST", { format: "16:9" }))).status).toBe(202);
    expect(lances.at(-1)).not.toContain("--html-in-canvas");
    expect(lances.at(-1)).not.toContain("--moteur");
  });
});

describe("préférences réglées dans le studio", () => {
  test("PUT écrit le fichier, GET les rend avec les valeurs d'usine ; une valeur invalide ou inconnue est refusée", async () => {
    const f = join(racine, "preferences.json");
    const avant = process.env.MS_PREFERENCES;
    process.env.MS_PREFERENCES = f;
    try {
      const r = await req("/api/reglages/preferences", json("PUT", { plafonds: { images: 2 }, prononciations: [["n8n", "n huit n"]] }));
      expect(r.status).toBe(200);
      expect(JSON.parse(readFileSync(f, "utf8")).plafonds).toEqual({ images: 2 });
      const lu = await (await req("/api/reglages")).json();
      expect(lu.preferences).toEqual({ plafonds: { images: 2 }, prononciations: [["n8n", "n huit n"]] });
      expect(lu.plafonds.images.max).toBe(0.5);
      expect((await (await req("/api/films/demo")).json()).plafondImages).toBe(2);
      for (const x of [{ plafonds: { images: -1 } }, { cleElevenLabs: "secret" }, { dossierFilms: "/tmp" }]) expect((await req("/api/reglages/preferences", json("PUT", x))).status).toBeGreaterThanOrEqual(400);
      expect(await (await req("/api/reglages/preferences", json("PUT", { plafonds: null, prononciations: null }))).json()).toEqual({});
    } finally { if (avant === undefined) delete process.env.MS_PREFERENCES; else process.env.MS_PREFERENCES = avant; }
  });
});

// Audit du 25/12 (lot A1) : la fin d'un travail est gardée, pour que l'éditeur dise « film prêt » ou l'échec.
describe("dernier travail fini", () => {
  let fins: ((code: number) => void)[];
  beforeEach(() => {
    fins = [];
    api = creerApi({ racine, jeton: JETON, lancer: (args, fin) => { lances.push(args); if (fin) fins.push(fin); } });
  });
  const detail = async () => (await req("/api/films/demo")).json();

  test("aucun travail fini : rien à dire", async () => {
    expect((await detail()).dernierTravail).toBeNull();
  });
  test("un rendu réussi est gardé avec son type, puis le travail n'est plus en cours", async () => {
    await req("/api/films/demo/rendu", json("POST", {}));
    expect((await detail()).dernierTravail).toBeNull();
    fins[0](0);
    const d = await detail();
    expect(d.travail).toBeNull();
    expect(d.dernierTravail).toMatchObject({ type: "rendu", ok: true });
    expect(Date.parse(d.dernierTravail.fin)).toBeGreaterThan(0);
  });
  test("un code de sortie non nul est un échec", async () => {
    await req("/api/films/demo/rendu", json("POST", {}));
    fins[0](1);
    expect((await detail()).dernierTravail).toMatchObject({ type: "rendu", ok: false });
  });
  test("un nouveau travail efface le précédent", async () => {
    await req("/api/films/demo/rendu", json("POST", {}));
    fins[0](1);
    await req("/api/films/demo/lint", json("POST", {}));
    expect((await detail()).dernierTravail).toBeNull();
  });
});

// Audit du 25/12 (lot A3) : les quatre formats d'un coup depuis l'interface, fichiers listés pour le téléchargement.
describe("rendu des quatre formats", () => {
  test("tousFormats lance « rendre --tous-formats » avec la musique et la qualité, sans format", async () => {
    lances.length = 0;
    expect((await req("/api/films/demo/rendu", json("POST", { tousFormats: true, musique: "wallpaper", qualite: "720p", format: "4:5" }))).status).toBe(202);
    expect(lances.at(-1)).toEqual(["rendre", join(racine, "demo"), "--tous-formats", "--musique", "wallpaper", "--qualite", "720p"]);
  });
  test("les fichiers d'exports/ sont listés dans l'ordre des formats, avec leur taille", async () => {
    expect((await (await req("/api/films/demo")).json()).exports).toEqual([]);
    mkdirSync(join(racine, "demo", "exports"), { recursive: true });
    writeFileSync(join(racine, "demo", "exports", "film-9x16.mp4"), "abc");
    writeFileSync(join(racine, "demo", "exports", "film-16x9.mp4"), "abcdef");
    writeFileSync(join(racine, "demo", "exports", "scene-02.mp4"), "x");
    expect((await (await req("/api/films/demo")).json()).exports).toEqual([
      { format: "16:9", fichier: "exports/film-16x9.mp4", octets: 6 },
      { format: "9:16", fichier: "exports/film-9x16.mp4", octets: 3 },
    ]);
  });
  test("après un nouveau rendu simple, ces fichiers sont dits périmés", async () => {
    const f = (n: string) => join(racine, "demo", n);
    const dater = (n: string, s: number) => utimesSync(f(n), s, s);
    const perimes = async () => (await (await req("/api/films/demo")).json()).exportsPerimes;
    const avait = existsSync(f("film.mp4"));
    writeFileSync(f("film.mp4"), "x");
    mkdirSync(f("exports"), { recursive: true });
    for (const x of ["16x9", "9x16"]) writeFileSync(f(`exports/film-${x}.mp4`), "abc");
    // Rendu des quatre : le film est écrit juste avant sa copie, les premiers formats sont plus vieux que lui.
    dater("exports/film-16x9.mp4", 1000); dater("film.mp4", 1100); dater("exports/film-9x16.mp4", 1100.5);
    expect(await perimes()).toBe(false);
    dater("film.mp4", 1200);
    expect(await perimes()).toBe(true);
    rmSync(f("exports"), { recursive: true });
    if (!avait) rmSync(f("film.mp4"));
  });
});
