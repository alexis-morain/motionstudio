// API du studio web (lot W3) : les mêmes adresses que le studio local, sur l'interface de stockage. Même détail que le
// studio local pour un même dossier (disque), puis le parcours web sur un stockage mémoire : liste, détail, storyboard,
// duplication, médias par plages, export et import en zip, refus en clair de ce que le web ne fait pas encore.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerApi } from "../src/serveur/api";
import { creerApiWeb } from "../src/stockage/api-web";
import { stockageDisque } from "../src/stockage/disque";
import { enregistrerRendu } from "../src/stockage/projets";
import { stockageMemoire } from "../src/stockage/stockage";
import { preparerFilm } from "../src/film/preparation";

const STORYBOARD = {
  da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: "logo.png" },
  scenes: [
    { type: "libre", duree: 4, intention: "Une scène libre de démonstration", fichier: "libres/01-demo.tsx", props: {} },
    { type: "fin", duree: 6, marque: "M", phrase: "Une phrase courte.", cta: "Allez sur m.fr" },
  ],
};
const FICHIERS: Record<string, string | Uint8Array> = {
  "storyboard.json": JSON.stringify(STORYBOARD),
  "etude.json": JSON.stringify({ url: "https://demo.fr", titre: "Démo", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, images: [] }),
  "projet.json": JSON.stringify({ url: "https://demo.fr" }),
  "libres/01-demo.tsx": "export default () => null;",
  "logo.png": new Uint8Array(100).map((_, i) => i),
  "videos/visite.mp4": new Uint8Array(1000).map((_, i) => i % 256),
};

async function memoire() {
  const s = stockageMemoire();
  for (const [c, d] of Object.entries(FICHIERS)) await s.ecrire("demo", c, d);
  const ecrits: string[] = [];
  const api = creerApiWeb(s, { apresEcriture: (p) => ecrits.push(p) });
  const req = async (chemin: string, init?: RequestInit) => (await api(new Request(`http://studio.local${chemin}`, init)))!;
  return { s, api, req, ecrits };
}

describe("studio web : même API que le studio local", () => {
  test("détail d'un même dossier identique (champs partagés)", async () => {
    const racine = mkdtempSync(join(tmpdir(), "ms-apiweb-"));
    for (const [c, d] of Object.entries(FICHIERS)) { mkdirSync(join(racine, "demo", c, ".."), { recursive: true }); writeFileSync(join(racine, "demo", c), d); }
    const local = creerApi({ racine, jeton: "jeton-de-test-0123456789", lancer: () => {} });
    const l = await (await local(new Request("http://localhost/api/films/demo", { headers: { "x-ms-jeton": "jeton-de-test-0123456789" } }))).json();
    const w = await (await creerApiWeb(stockageDisque(racine))(new Request("http://localhost/api/films/demo")))!.json();
    for (const k of ["nom", "titre", "url", "format", "etat", "storyboard", "codes", "projet", "etude", "storyboardMd", "videos", "versions", "rendu", "reference"]) expect([k, w[k]]).toEqual([k, l[k]]);
    expect(Math.round(w.dateStoryboard)).toBe(Math.round(l.dateStoryboard));
    const liste = await (await local(new Request("http://localhost/api/films", { headers: { "x-ms-jeton": "jeton-de-test-0123456789" } }))).json();
    const listeWeb = await (await creerApiWeb(stockageDisque(racine))(new Request("http://localhost/api/films")))!.json();
    expect(listeWeb.map((x: { nom: string; etat: string }) => [x.nom, x.etat])).toEqual(liste.map((x: { nom: string; etat: string }) => [x.nom, x.etat]));
  });
});

describe("studio web : film depuis un site (lot W5)", () => {
  test("projet créé (projet.json et journal, étude menée ensuite par la page), nom tiré de l'adresse, refus en clair", async () => {
    const s = stockageMemoire();
    const api = creerApiWeb(s);
    const req = async (chemin: string, init?: RequestInit) => (await api(new Request(`http://studio.local${chemin}`, init)))!;
    const r = await req("/api/films", { method: "POST", body: JSON.stringify({ url: "https://www.atelier-test.fr/", brief: "Portes ouvertes", modele: "lancement", format: "9:16", duree: "auto", voixOff: null }) });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ nom: "atelier-test-fr", etude: "page" });
    expect((await s.lister("atelier-test-fr")).map((f) => f.chemin).sort()).toEqual(["projet.json", "travail.log"]);
    expect((await (await req("/api/films")).json()).map((x: { nom: string; url: string }) => [x.nom, x.url])).toEqual([["atelier-test-fr", "https://www.atelier-test.fr/"]]);
    const d = await (await req("/api/films/atelier-test-fr")).json();
    expect(d.projet).toMatchObject({ url: "https://www.atelier-test.fr/", sansSite: false, brief: "Portes ouvertes", format: "9:16" });
    expect(d.etat).toBe("vide");
    expect((await (await req("/api/films", { method: "POST", body: JSON.stringify({ url: "https://www.atelier-test.fr/" }) })).json()).nom).toBe("atelier-test-fr-2");
    expect((await (await req("/api/films", { method: "POST", body: JSON.stringify({ url: "ftp://x.fr" }) })).json()).erreur).toContain("URL attendue");
    expect((await req("/api/films", { method: "POST", body: JSON.stringify({ url: "https://x.fr", modele: "inconnu" }) })).status).toBe(400);
  });
});

describe("studio web : parcours sur un stockage mémoire", () => {
  test("liste, détail, storyboard enregistré (et refusé s'il a changé ou désigne un fichier absent)", async () => {
    const { req, ecrits } = await memoire();
    expect((await (await req("/api/films")).json()).map((x: { nom: string }) => x.nom)).toEqual(["demo"]);
    const d = await (await req("/api/films/demo")).json();
    expect(d.codes).toEqual({ "libres/01-demo.tsx": "export default () => null;" });
    const nouveau = { ...STORYBOARD, scenes: [STORYBOARD.scenes[0], { ...STORYBOARD.scenes[1], phrase: "Une autre phrase." }] };
    const ok = await req("/api/films/demo/storyboard", { method: "PUT", body: JSON.stringify(nouveau), headers: { "x-date-storyboard": String(d.dateStoryboard) } });
    expect(ok.status).toBe(200);
    expect(ecrits).toEqual(["demo"]);
    const d2 = await (await req("/api/films/demo")).json();
    expect(d2.storyboard.scenes[1].phrase).toBe("Une autre phrase.");
    expect(d2.storyboardMd).toContain("Une autre phrase.");
    const perime = await req("/api/films/demo/storyboard", { method: "PUT", body: JSON.stringify(nouveau), headers: { "x-date-storyboard": String(d.dateStoryboard - 5000) } });
    expect(perime.status).toBe(409);
    const absent = await req("/api/films/demo/storyboard", { method: "PUT", body: JSON.stringify({ ...STORYBOARD, da: { ...STORYBOARD.da, logo: "absent.png" } }) });
    expect(absent.status).toBe(400);
    expect((await absent.json()).erreur).toContain("absent.png");
    const sortant = await req("/api/films/demo/storyboard", { method: "PUT", body: JSON.stringify({ ...STORYBOARD, da: { ...STORYBOARD.da, logo: "../x.png" } }) });
    expect((await sortant.json()).erreur).toContain("sort du dossier");
  });

  test("médias par plages d'octets ; chemins qui sortent refusés", async () => {
    const { req } = await memoire();
    const r = await req("/media/demo/videos/visite.mp4", { headers: { range: "bytes=10-19" } });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 10-19/1000");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect((await req("/media/demo/videos/visite.mp4", { headers: { range: "bytes=-5" } })).headers.get("content-range")).toBe("bytes 995-999/1000");
    expect((await req("/media/demo/videos/visite.mp4", { headers: { range: "bytes=5000-" } })).status).toBe(416);
    expect((await req("/media/demo/absent.mp4")).status).toBe(404);
    for (const c of ["/media/demo/..%2Fsecret", "/media/..%2F/x", "/media/demo/a%2F..%2F..%2Fx", "/api/films/..%2Fdemo"]) expect((await req(c)).status).toBe(400);
    expect(await creerApiWeb(stockageMemoire())(new Request("http://x/index.html"))).toBeNull();
  });

  test("dupliquer, exporter puis importer : même projet", async () => {
    const { req, s } = await memoire();
    await s.ecrire("demo", "travail.log", "journal");
    expect((await (await req("/api/films/demo/dupliquer", { method: "POST" })).json()).nom).toBe("demo-copie");
    expect((await s.lister("demo-copie")).map((f) => f.chemin)).not.toContain("travail.log");
    const zip = await (await req("/api/films/demo/exporter")).blob();
    const imp = await req("/api/films/importer?nom=Démo%20importée.zip", { method: "POST", body: zip });
    expect(imp.status).toBe(201);
    const nom = (await imp.json()).nom;
    expect(nom).toBe("demo-importee");
    const a = (await s.lister("demo")).filter((f) => f.chemin !== "travail.log").map((f) => [f.chemin, f.taille]);
    expect((await s.lister(nom)).map((f) => [f.chemin, f.taille])).toEqual(a);
    expect((await req("/api/films/importer?nom=x", { method: "POST", body: new Blob(["pas un zip"]) })).status).toBe(400);
  });

  test("rendu enregistré : film, fiche et version ; détail à jour", async () => {
    const { req, s } = await memoire();
    const { film } = preparerFilm(STORYBOARD);
    expect(await enregistrerRendu(s, "demo", film, new Blob([new Uint8Array(50)]), { moteur: "web", images: 300 })).toBe(1);
    expect(await enregistrerRendu(s, "demo", film, new Blob([new Uint8Array(60)]), { moteur: "web", images: 300 })).toBe(2);
    const d = await (await req("/api/films/demo")).json();
    expect(d.etat).toBe("film");
    expect(d.versions.map((v: { n: number }) => v.n)).toEqual([2, 1]);
    expect(d.rendu).toMatchObject({ moteur: "web", images: 300 });
  });

  test("ce que le web ne fait pas encore : 501 en clair ; listes vides", async () => {
    const { req } = await memoire();
    for (const [c, m] of [["/api/films/demo/rendu", "POST"], ["/api/films/demo/voix", "POST"], ["/api/films/demo/scenes/1/libre", "POST"]] as const) {
      const r = await req(c, { method: m, body: "{}" });
      expect([c, r.status]).toEqual([c, 501]);
      expect((await r.json()).erreur).toContain("version web");
    }
    expect(await (await req("/api/musiques")).json()).toEqual({});
    expect(await (await req("/api/marques")).json()).toEqual([]);
  });

  test("lot W7 : film sans site créé (brief seul, police servie par le studio), modèles, travail en cours et journal, annulation", async () => {
    const s = stockageMemoire();
    const api = creerApiWeb(s, { police: async () => new Blob([new Uint8Array([7, 7, 7])]) });
    const req = async (chemin: string, init?: RequestInit) => (await api(new Request(`http://studio.local${chemin}`, init)))!;
    expect(Object.keys(await (await req("/api/modeles")).json())).toContain("lancement");
    const r = await req("/api/films", { method: "POST", body: JSON.stringify({ sansSite: true, titre: "Atelier Dubois", brief: "Réparations à Tours", modele: "lancement", format: "9:16", duree: "auto", voixOff: null }) });
    expect(r.status).toBe(201);
    const { nom } = await r.json();
    expect(nom).toBe("atelier-dubois");
    const d = await (await req(`/api/films/${nom}`)).json();
    expect(d.etat).toBe("etude");
    expect(d.projet).toMatchObject({ sansSite: true, format: "9:16", brief: "Réparations à Tours" });
    expect(d.etude).toMatchObject({ titre: "Atelier Dubois", police: "Figtree" });
    expect(d.travail).toBeNull();
    expect((await req("/api/films", { method: "POST", body: "{}" })).status).toBe(400);
    expect((await req("/api/films", { method: "POST", body: JSON.stringify({ sansSite: true, modele: "inconnu", titre: "x" }) })).status).toBe(400);
    // Travail mené par la page : marque et journal lus par le détail.
    await s.ecrire(nom, "web/travail.json", JSON.stringify({ type: "génération", debut: "2026-12-08T10:00:00.000Z", maj: Date.now() }));
    await s.ecrire(nom, "travail.log", "storyboard : essai 1/3, appel à Claude…\n");
    const e = await (await req(`/api/films/${nom}`)).json();
    expect(e.travail).toEqual({ type: "génération", debut: "2026-12-08T10:00:00.000Z" });
    expect(e.journal).toEqual(["storyboard : essai 1/3, appel à Claude…"]);
    expect((await (await req("/api/films")).json())[0].travail).toEqual({ type: "génération", debut: "2026-12-08T10:00:00.000Z" });
    // Annulation d'une retouche : version gardée dans historique/ remise.
    const { req: r2, s: s2 } = await memoire();
    await s2.ecrire("demo", "historique/0001-x-scene-2.json", JSON.stringify(STORYBOARD));
    await s2.ecrire("demo", "storyboard.json", JSON.stringify({ ...STORYBOARD, scenes: [STORYBOARD.scenes[0], { ...STORYBOARD.scenes[1], phrase: "Autre." }] }));
    expect((await (await r2("/api/films/demo")).json()).historique).toBe(1);
    const a = await r2("/api/films/demo/annuler", { method: "POST" });
    expect(await a.json()).toEqual({ message: "modification annulée (scène 2)" });
    expect((await (await r2("/api/films/demo")).json()).storyboard.scenes[1].phrase).toBe("Une phrase courte.");
    expect((await r2("/api/films/demo/annuler", { method: "POST" })).status).toBe(400);
  });
});
