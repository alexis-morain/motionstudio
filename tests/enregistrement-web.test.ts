// Lot W6 : clics d'un enregistrement fait dans la page, ramenés dans le repère de la vidéo, et route du studio web qui
// range la vidéo convertie et son journal (zoom au rendu, comme une visite filmée sur le Mac).
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { journalClicsPage } from "../src/zoom/clics-page";
import { imagesClesZoom } from "../src/zoom/zoom";
import { creerApiWeb } from "../src/stockage/api-web";
import { stockageMemoire } from "../src/stockage/stockage";
import { preparerRenduWeb } from "../src/film/preparation";
import { lireTexte } from "../src/stockage/stockage";
import { adresseFilmable, lireClicPage, SCRIPT_CLICS } from "../src/zoom/page-filmee";

setDefaultTimeout(60_000); // ffmpeg et SQLite peuvent dépasser 5 s sur une machine chargée

describe("clics notés dans la page", () => {
  test("datés depuis la première image, placés en pixels de la vidéo (zone découpée, écran Retina)", () => {
    const j = journalClicsPage(
      [{ t: 1500, x: 300, y: 250 }, { t: 1200, x: 120, y: 90 }, { t: 900, x: 200, y: 200 }, { t: 9000, x: 200, y: 200 }, { t: 2000, x: 10, y: 10 }],
      { debut: 1000, video: { largeur: 1600, hauteur: 1000 }, zone: { x: 100, y: 50, largeur: 800, hauteur: 500 }, duree: 5 },
    );
    expect(j).toEqual({ largeur: 1600, hauteur: 1000, clics: [{ t: 0.2, x: 40, y: 80 }, { t: 0.5, x: 400, y: 400 }] });
    // Le zoom en tire des images clés comme pour une visite filmée.
    expect(imagesClesZoom(j.clics, j).some((k) => k.echelle > 1)).toBe(true);
  });

  test("au plus 200 clics (plafond du schéma de la scène vidéo)", () => {
    const clics = Array.from({ length: 250 }, (_, i) => ({ t: 1000 + i * 10, x: 5, y: 5 }));
    expect(journalClicsPage(clics, { debut: 1000, video: { largeur: 100, hauteur: 100 }, zone: { x: 0, y: 0, largeur: 100, hauteur: 100 } }).clics).toHaveLength(200);
  });
});

describe("route des vidéos du studio web", () => {
  async function projet() {
    const s = stockageMemoire();
    await s.ecrire("film", "storyboard.json", JSON.stringify({ da: { fond: "#ffffff", texte: "#111111", accent: "#ff5500", police: { famille: "Figtree", fichiers: [{ poids: "400", chemin: "p.woff2" }] }, logo: null, logoFond: null }, scenes: [{ type: "fin", duree: 3, marque: "M", phrase: "P", cta: "c" }] }));
    return { s, api: creerApiWeb(s) };
  }
  const envoi = (fichier: File, clics?: string) => {
    const d = new FormData();
    d.append("fichier", fichier);
    if (clics !== undefined) d.append("clics", clics);
    return new Request("http://studio/api/films/film/videos", { method: "POST", body: d });
  };

  test("MP4 et journal rangés dans videos/ ; le rendu web pose les clics sur la scène vidéo", async () => {
    const { s, api } = await projet();
    const journal = { largeur: 1280, hauteur: 720, clics: [{ t: 1.2, x: 600, y: 300 }, { t: "x", x: 1, y: 1 }] };
    const r = await api(envoi(new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], "Démo du site.mp4", { type: "video/mp4" }), JSON.stringify(journal)));
    expect(r!.status).toBe(201);
    const { video, clics } = await r!.json() as { video: string; clics: number };
    expect(video).toMatch(/^videos\/demo-du-site-\d+\.mp4$/);
    expect(clics).toBe(1);
    expect(JSON.parse((await lireTexte(s, "film", video.replace(".mp4", ".clics.json")))!)).toEqual({ largeur: 1280, hauteur: 720, clics: [{ t: 1.2, x: 600, y: 300 }] });
    const sb = JSON.parse((await lireTexte(s, "film", "storyboard.json"))!);
    sb.scenes.unshift({ type: "video", duree: 4, titre: "La démo", fichier: video });
    await s.ecrire("film", "storyboard.json", JSON.stringify(sb));
    const p = await preparerRenduWeb({ texte: (c) => lireTexte(s, "film", c) }, null);
    const sc = p.film.scenes[0];
    expect(sc.type === "video" && sc.clics?.clics).toEqual([{ t: 1.2, x: 600, y: 300 }]);
  });

  test("sans clic : pas de journal ; refus d'un format non converti, d'un faux MP4, d'un journal illisible", async () => {
    const { s, api } = await projet();
    const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
    const r = await api(envoi(new File([mp4], "ecran.mp4", { type: "video/mp4" })));
    const { video } = await r!.json() as { video: string };
    expect(await s.lire("film", video.replace(".mp4", ".clics.json"))).toBeNull();
    expect((await api(envoi(new File([new Uint8Array(8)], "ecran.webm", { type: "video/webm" }))))!.status).toBe(400);
    expect((await api(envoi(new File([mp4], "ecran.mp4", { type: "video/mp4" }), "{pas du json")))!.status).toBe(400);
    const faux = await api(envoi(new File([new Uint8Array(8)], "ecran.mp4", { type: "video/mp4" })));
    expect(faux!.status).toBe(400);
    expect(await faux!.json()).toEqual({ erreur: "ce fichier n'est pas un MP4" });
    // Trop gros : refusé avant toute écriture (la taille est lue sur le fichier, sans le charger).
    const gros = new File([mp4, new Uint8Array(501 * 1024 * 1024)], "gros.mp4", { type: "video/mp4" });
    expect((await api(envoi(gros)))!.status).toBe(413);
    expect((await s.lister("film")).filter((f) => f.chemin.startsWith("videos/"))).toHaveLength(1);
  });

  test("journal des clics borné à la lecture : dans l'image, temps positif, 200 au plus, taille plausible", () => {
    const { lireClicsVisite } = require("../src/zoom/journal") as typeof import("../src/zoom/journal");
    const clics = [{ t: -1, x: 1, y: 1 }, { t: 1, x: 2000, y: 1 }, { t: 2, x: 5, y: 5 }, ...Array.from({ length: 300 }, (_, i) => ({ t: 3 + i, x: 1, y: 1 }))];
    const j = lireClicsVisite(JSON.stringify({ largeur: 1280, hauteur: 720, clics }));
    expect(j.clics).toHaveLength(200);
    expect(j.clics[0]).toEqual({ t: 2, x: 5, y: 5 });
    expect(() => lireClicsVisite(JSON.stringify({ largeur: 1e9, hauteur: 720, clics: [] }))).toThrow(/invalide/);
    expect(() => lireClicsVisite("x".repeat(100_001))).toThrow(/trop long/);
  });
});

describe("page filmée dans le studio web", () => {
  test("adresse absolue http(s), d'une autre origine que le studio, sans identifiants", () => {
    const studio = "http://127.0.0.1:4320";
    expect(adresseFilmable("https://saasradar.fr/outils", studio)).toEqual({ ok: true, url: "https://saasradar.fr/outils" });
    expect(adresseFilmable("/essai-demo/", studio)).toMatchObject({ ok: false, raison: expect.stringMatching(/adresse complète/) });
    expect(adresseFilmable("http://127.0.0.1:4320/#/film", studio)).toMatchObject({ ok: false, raison: expect.stringMatching(/studio lui-même/) });
    expect(adresseFilmable("javascript:alert(1)", studio).ok).toBe(false);
    expect(adresseFilmable("https://a:b@exemple.fr/", studio).ok).toBe(false);
    expect(adresseFilmable("http://127.0.0.1:4999/demo", studio).ok).toBe(true); // autre port, autre origine
  });

  test("messages de clic de la page filmée : forme exacte, nombres bornés", () => {
    expect(lireClicPage({ ms: "clic-page", x: 10, y: 20 })).toEqual({ x: 10, y: 20 });
    for (const m of [null, "clic", { ms: "autre", x: 1, y: 1 }, { ms: "clic-page", x: "1", y: 1 }, { ms: "clic-page", x: -1, y: 1 }, { ms: "clic-page", x: 1, y: Infinity }, { ms: "clic-page", x: 1e6, y: 1 }])
      expect(lireClicPage(m)).toBeNull();
    expect(SCRIPT_CLICS).toContain("postMessage");
  });
});
