// Rendu dans la page (lots W1 et W2) : un film court rendu par la page de rendu (ui/rendu/) dans Chrome piloté par
// Playwright, sans serveur de rendu Remotion. Vérifie image (taille, nombre d'images), son mis au niveau dans la page
// (-15 LUFS à 1 LU près, crête sous -3 dBFS, mesurés par ffmpeg), plage de couleur, et le serveur local de la page.
// Environ 15 s (page construite une fois, 4 à 5 s, puis gardée tant que src/ et ui/rendu/ ne changent pas).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { filmPiege, ouvrirCible } from "./aides/scenes-piegees";
import { join } from "node:path";
import { filmCourt } from "./aides/film-court";
import { CSP_PAGE, fichierServi, NOM_TEMOIN, rendreDansLaPage, servirRendu } from "../src/rendu/rendre-web";
import { mesurer } from "../src/rendu/son";
import { sonder } from "../src/rendu/rendre";
import { controlerRendu } from "../src/controle";

let dossier = "";

beforeAll(() => { dossier = filmCourt(); });

describe("serveur de la page de rendu", () => {
  test("fichiers servis : dans la racine seulement", () => {
    expect(fichierServi(dossier, "storyboard.json")).toBe(join(dossier, "storyboard.json"));
    expect(fichierServi(dossier, "voix/01.wav")).toBe(join(dossier, "voix/01.wav"));
    for (const c of ["../etc/passwd", "%2e%2e/x", "/etc/passwd", "voix//01.wav", "absent.json", "voix", "%E0%A4%A"]) expect(fichierServi(dossier, c)).toBeNull();
  });

  test("routes : témoin exigé partout, jetons d'envoi et de référence donnés une fois, une seule sortie", async () => {
    const s = servirRendu(dossier, { dist: dossier });
    try {
      const avec = { headers: { cookie: `${NOM_TEMOIN}=${s.cookie}` } };
      // Sans le témoin (un autre programme de la machine) : rien, pas même la page.
      for (const c of ["/", "/film/storyboard.json", "/jeton-envoi", "/jeton-reference"]) expect((await fetch(`${s.url}${c}`)).status).toBe(403);
      expect((await fetch(`${s.url}/film/storyboard.json`, { headers: { cookie: `${NOM_TEMOIN}=${"0".repeat(48)}` } })).status).toBe(403);
      expect((await fetch(`${s.url}/film/storyboard.json`, avec)).status).toBe(200);
      expect((await fetch(`${s.url}/film/..%2f..%2fetc%2fpasswd`, avec)).status).toBe(404);
      writeFileSync(join(dossier, "index.html"), "<p>page</p>");
      expect((await fetch(`${s.url}/`, avec)).headers.get("content-security-policy")).toBe(CSP_PAGE);
      expect((await fetch(`${s.url}/film/storyboard.json`, { ...avec, method: "PUT", body: "x" })).status).toBe(405);
      // Jeton d'envoi : donné une fois (au code de la page, avant toute scène) ; sans lui, rien n'est reçu.
      const envoi = await (await fetch(`${s.url}/jeton-envoi`, avec)).text();
      expect((await fetch(`${s.url}/jeton-envoi`, avec)).status).toBe(403);
      expect((await fetch(`${s.url}/sortie`, { ...avec, method: "POST", body: new Uint8Array([9]) })).status).toBe(403);
      expect((await fetch(`${s.url}/sortie?jeton=${"a".repeat(48)}`, { ...avec, method: "POST", body: new Uint8Array([9]) })).status).toBe(403);
      expect((await fetch(`${s.url}/bilan`, { ...avec, method: "POST", body: "{}" })).status).toBe(403);
      expect((await fetch(`${s.url}/sortie?jeton=${envoi}`, { ...avec, method: "POST", body: new Uint8Array([1, 2, 3]) })).status).toBe(200);
      expect([...(await s.sortie)]).toEqual([1, 2, 3]);
      expect((await fetch(`${s.url}/sortie?jeton=${envoi}`, { ...avec, method: "POST", body: new Uint8Array([4]) })).status).toBe(403); // une seule sortie
      // Référence du filigrane : jeton à part, donné une fois ; le jeton d'envoi ne l'ouvre pas.
      expect((await fetch(`${s.url}/filigrane?jeton=${envoi}`, { ...avec, method: "POST", body: new Uint8Array([7]) })).status).toBe(403);
      const ref = await (await fetch(`${s.url}/jeton-reference`, avec)).text();
      expect((await fetch(`${s.url}/filigrane?jeton=${ref}`, { ...avec, method: "POST", body: new Uint8Array([5, 6]) })).status).toBe(200);
      expect([...(await s.reference)]).toEqual([5, 6]);
      expect((await fetch(`${s.url}/filigrane?jeton=${ref}`, { ...avec, method: "POST", body: new Uint8Array([8]) })).status).toBe(403);
      // Safari : l'entrée pose le témoin une seule fois.
      const e = await fetch(`${s.url}/entree?c=${s.cookie}&auto=1`, { redirect: "manual" });
      expect(e.status).toBe(303);
      expect(e.headers.get("set-cookie")).toMatch(/HttpOnly/);
      expect((await fetch(`${s.url}/entree?c=${s.cookie}`, { redirect: "manual" })).status).toBe(403);
    } finally { s.arreter(); }
  });
});

describe("rendu dans Chrome", () => {
  let r: Awaited<ReturnType<typeof rendreDansLaPage>>;
  let fichier = "";
  beforeAll(async () => {
    r = await rendreDansLaPage(dossier, { qualite: "720p", delaiSecondes: 90 });
    fichier = join(dossier, "web.mp4");
    if (r.fichier) writeFileSync(fichier, r.fichier);
  }, 120_000);
  afterAll(() => {});

  test("le film sort, à la bonne taille et au bon nombre d'images", () => {
    expect(r.bilan.erreur).toBeUndefined();
    expect(r.bilan.ok).toBe(true);
    expect(r.console.filter((l) => l.startsWith("requête refusée"))).toEqual([]);
    const p = Bun.spawnSync(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames,color_range", "-of", "json", fichier]);
    const flux = JSON.parse(p.stdout.toString()).streams as { codec_type: string; width?: number; height?: number; nb_read_frames?: string; color_range?: string }[];
    const video = flux.find((f) => f.codec_type === "video")!;
    expect([video.width, video.height]).toEqual([1280, 720]);
    expect(Number(video.nb_read_frames)).toBe(r.bilan.images!);
    expect(video.color_range).toBe("tv");
    expect(flux.some((f) => f.codec_type === "audio")).toBe(true);
    // Le son ne déborde pas de la vidéo (même contrôle que le rendu serveur, lot 5.2).
    expect(controlerRendu(sonder(fichier), { images: r.bilan.images!, largeur: 1280, hauteur: 720 })).toEqual([]);
  });

  test("son mis au niveau dans la page : -15 LUFS à 1 LU près, crête sous -3 dBFS", () => {
    const m = mesurer(fichier)!;
    expect(Math.abs(m.integre + 15)).toBeLessThanOrEqual(1);
    expect(m.crete).toBeLessThan(-3);
    expect(r.bilan.son?.gain).toBeDefined();
  });

  test("finitions web : la sonde de mise en page a mesuré chaque image de contrôle pendant le rendu", async () => {
    const { controlesParScene } = await import("../src/film/mise-en-page");
    const { preparerFilm } = await import("../src/film/preparation");
    const { rassemblerMesures } = await import("../src/film/lint-commun");
    const f = preparerFilm(JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"))).film;
    const lint = rassemblerMesures(r.bilan.lint ?? [], controlesParScene(f));
    expect(lint.map((s) => s.erreur)).toEqual(lint.map(() => undefined));
    expect(lint.flatMap((s) => s.defauts)).toEqual([]);
  });
});

// Retour du checker (W1 à W3) : la seconde barrière du rendu serveur (évaluation fermée après la compilation, aucune
// nouvelle fenêtre) vaut aussi au rendu web ; une scène libre en erreur fait échouer le rendu, raison en clair.
describe("scènes libres au rendu web", () => {
  let cible: ReturnType<typeof ouvrirCible>;
  beforeAll(() => { cible = ouvrirCible(); });
  afterAll(() => cible.fermer());

  test("scène libre saine : rendue", async () => {
    const d = filmPiege([], cible.adresse);
    mkdirSync(join(d, "libres"), { recursive: true });
    copyFileSync(join(import.meta.dir, "fixtures/scenes-studio-web/saine.tsx"), join(d, "libres/saine.tsx"));
    const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    sb.scenes.unshift({ type: "libre", duree: 2.5, intention: "scène saine de démonstration", props: { titre: "Saine" }, fichier: "libres/saine.tsx" });
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
    const r = await rendreDansLaPage(d, { qualite: "720p", delaiSecondes: 90 });
    expect(r.bilan.erreur).toBeUndefined();
    expect(r.bilan.ok).toBe(true);
  }, 120_000);

  test("lint-forge : la scène forge « aucun défaut » dans la console, le défaut réel reste vu (canal signé)", async () => {
    const d = filmPiege([], cible.adresse);
    mkdirSync(join(d, "libres"), { recursive: true });
    copyFileSync(join(import.meta.dir, "fixtures/scenes-studio-web/lint-forge.tsx"), join(d, "libres/forge.tsx"));
    const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
    sb.scenes.unshift({ type: "libre", duree: 2.5, intention: "scène qui forge le contrôle", props: { titre: "Un titre bien trop long pour le cadre" }, fichier: "libres/forge.tsx" });
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(sb));
    const r = await rendreDansLaPage(d, { qualite: "720p", delaiSecondes: 90 });
    expect(r.bilan.ok).toBe(true);
    const { controlesParScene } = await import("../src/film/mise-en-page");
    const { preparerFilm } = await import("../src/film/preparation");
    const { rassemblerMesures } = await import("../src/film/lint-commun");
    const lint = rassemblerMesures(r.bilan.lint ?? [], controlesParScene(preparerFilm(sb).film));
    expect(lint[0].defauts).toContainEqual(expect.objectContaining({ regle: "hors-cadre", cote: "droite", texte: expect.stringContaining("Un titre bien trop long") }));
    expect(r.bilan.lintIgnorees).toBeGreaterThan(0);
  }, 120_000);

  for (const [nom, raison] of [["eval-par-le-dom", /bloqué par le bac à sable \((script-src|script-src-elem|script-src-attr)\)/], ["fenetre-surgissante", /nouvelle fenêtre interdite par le bac à sable/]] as const) {
    test(`${nom} : rendu en échec, raison en clair, aucune évasion`, async () => {
      // 45 s par essai : un rendu piégé s'arrête en 2 à 4 s ; une page figée est refaite une fois (rendreDansLaPage).
      const r = await rendreDansLaPage(filmPiege([nom], cible.adresse), { qualite: "720p", delaiSecondes: 45 });
      expect(r.bilan.ok).toBe(false);
      expect(r.bilan.erreur).toMatch(raison);
      expect(r.bilan.erreur).not.toContain("ÉVASION");
      expect(r.console.join("\n")).not.toContain("ÉVASION");
      expect(cible.recues).toEqual([]);
    }, 120_000);
  }
});
