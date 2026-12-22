// Lot W8 : film de référence dans le studio web, hors navigateur : téléchargement par le service (faux service), vidéo
// copiée dans le projet, détection des plans (fausse, la vraie est dans Chrome : tests/studio-web-reference.test.ts),
// fiche de style par Claude (fausse branche), import d'un fichier, conversion d'un format illisible.
import { describe, expect, test } from "bun:test";
import { stockageMemoire, lireJson, lireTexte } from "../src/stockage/stockage";
import { analyserReferenceWeb, ErreurReferenceWeb, poserFichierReference, telechargerReference, VIDEO_REFERENCE } from "../src/web/reference-web";
import { coupesDepuisDifferences, distanceHistogrammes, ErreurVideoReference, histogrammeCouleurs, type DetectionPlans } from "../src/web/plans-web";
import type { Claude } from "../src/claude/types";
import type { ContexteClaude } from "../src/web/claude-projet";
import { messageEchec } from "../src/reference/echecs";

const VIDEO = new Blob([new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);

function fauxService(o: { erreur?: { statut: number; code: string; message: string }; manque?: boolean; reseau?: boolean } = {}) {
  const requetes: { url: string; methode: string; entetes: Record<string, string>; corps: string }[] = [];
  const f = (async (u: string, i: RequestInit = {}) => {
    requetes.push({ url: u, methode: i.method ?? "GET", entetes: i.headers as Record<string, string>, corps: String(i.body ?? "") });
    if (o.reseau) throw new Error("fetch failed");
    if (u.endsWith("/v1/reference")) {
      if (o.erreur) return Response.json({ erreur: { code: o.erreur.code, message: o.erreur.message } }, { status: o.erreur.statut });
      return Response.json({ id: "ref-x-1234", fichier: "reference.mp4", taille: VIDEO.size, duree: 14.2, secondes: 6.3, credits: { debites: 0, solde: 9 } });
    }
    if (o.manque) return Response.json({ erreur: { code: "introuvable", message: "x" } }, { status: 404 });
    return new Response(VIDEO);
  }) as unknown as typeof fetch;
  return { f, requetes };
}
const ctx = (f: typeof fetch, journal: string[] = []) => ({ s: stockageMemoire(), nom: "film", service: "https://service.test/", session: "session-0123", journal: (l: string) => journal.push(l), fetch: f });

describe("téléchargement par le service", () => {
  test("la vidéo est copiée dans le projet, session en en-tête, clé d'idempotence tirée, journal", async () => {
    const { f, requetes } = fauxService();
    const journal: string[] = [];
    const c = ctx(f, journal);
    const v = await telechargerReference(c, "https://www.youtube.com/watch?v=jNQXAC9IVRw");
    expect(v.size).toBe(VIDEO.size);
    expect((await c.s.lire("film", VIDEO_REFERENCE))!.size).toBe(VIDEO.size);
    expect(requetes[0]).toMatchObject({ url: "https://service.test/v1/reference", methode: "POST" });
    expect(requetes[0].entetes.authorization).toBe("Bearer session-0123");
    expect(JSON.parse(requetes[0].corps)).toMatchObject({ url: "https://www.youtube.com/watch?v=jNQXAC9IVRw" });
    expect(JSON.parse(requetes[0].corps).idempotence).toMatch(/^ref-film-[0-9a-f]{8}$/);
    expect(requetes[1].url).toBe("https://service.test/v1/reference/ref-x-1234/reference.mp4");
    expect(journal.join("\n")).toContain("6.3 s");
  });

  test("échec classé du service : son message tel quel, avec le code", async () => {
    const message = messageEchec("prive", "vimeo.com") + " Aucun crédit débité (solde : 9).";
    const { f } = fauxService({ erreur: { statut: 422, code: "prive", message } });
    const e = await telechargerReference(ctx(f), "https://vimeo.com/1").catch((x) => x);
    expect(e).toBeInstanceOf(ErreurReferenceWeb);
    expect(e.code).toBe("prive");
    expect(e.message).toBe(message);
    expect(e.message).toMatch(/importe plutôt le fichier/i);
  });

  test("pas de crédits, pas de réseau, fichier disparu", async () => {
    const credits = await telechargerReference(ctx(fauxService({ erreur: { statut: 402, code: "credits", message: "x" } }).f), "https://exemple.fr/v").catch((x) => x);
    expect(credits.code).toBe("credits");
    const reseau = await telechargerReference(ctx(fauxService({ reseau: true }).f), "https://exemple.fr/v").catch((x) => x);
    expect(reseau.message).toContain("Le service Motion Studio ne répond pas");
    const manque = await telechargerReference(ctx(fauxService({ manque: true }).f), "https://exemple.fr/v").catch((x) => x);
    expect(manque.message).toBe("vidéo de référence introuvable : relance le téléchargement");
  });

  test("aucune clé Anthropic ne part au service", async () => {
    const { f, requetes } = fauxService();
    await telechargerReference(ctx(f), "https://exemple.fr/v");
    expect(requetes.map((r) => JSON.stringify(r)).join()).not.toContain("sk-ant");
  });
});

const detection = (n = 3): DetectionPlans => ({
  duree: n * 4,
  plans: Array.from({ length: n }, (_, i) => ({ debut: i * 4, fin: (i + 1) * 4 })),
  images: Array.from({ length: n }, (_, i) => new Blob([new Uint8Array([0xff, 0xd8, i])], { type: "image/jpeg" })),
});
const FICHE = { accroche: "Une question", plans: [{ debut: 0, fin: 4, description: "Titre" }, { debut: 4, fin: 8, description: "Démo", transition: "glissement" }, { debut: 8, fin: 12, description: "Appel" }], rythme: "posé", reste: ["l'ordre"], remplace: ["la marque"] };

function contexteClaude(reponses: string[], appels: unknown[] = []): ContexteClaude {
  const claude: Claude = {
    branche: "worker",
    appeler: async (route, donnees) => {
      appels.push({ route, donnees });
      return { texte: reponses.shift() ?? "", modele: "sonnet", jetons: { entree: 10, sortie: 10 }, cout: 0, fournisseur: "worker" } as never;
    },
  };
  return { s: stockageMemoire(), nom: "film", claude, journal: () => {} };
}

describe("fiche de style", () => {
  test("plans, images clés rangées, fiche écrite (json pour le storyboard, md pour le client)", async () => {
    const appels: { route: string; donnees: { plans: { image: string; debut: number; fin: number }[] } }[] = [];
    const c = contexteClaude([JSON.stringify(FICHE)], appels);
    const fiche = await analyserReferenceWeb(c, VIDEO, { detecter: async () => detection() });
    expect(fiche.plans.length).toBe(3);
    expect(appels[0].route).toBe("fiche");
    expect(appels[0].donnees.plans.map((p) => p.image)).toEqual(["reference/images/plan-1.jpg", "reference/images/plan-2.jpg", "reference/images/plan-3.jpg"]);
    expect((await c.s.lire("film", "reference/images/plan-2.jpg"))!.size).toBe(3);
    expect(await lireJson(c.s, "film", "reference/fiche.json")).toEqual(FICHE);
    expect(await lireTexte(c.s, "film", "reference/reference.md")).toContain("# Fiche de référence");
  });

  test("réponse sans fiche JSON : redemandée une fois, puis erreur claire", async () => {
    const c = contexteClaude(["pas de json", JSON.stringify(FICHE)]);
    expect((await analyserReferenceWeb(c, VIDEO, { detecter: async () => detection() })).plans.length).toBe(3);
    const d = contexteClaude(["rien", "toujours rien"]);
    await expect(analyserReferenceWeb(d, VIDEO, { detecter: async () => detection() })).rejects.toThrow("la fiche de la référence n'a pas pu être écrite");
  });

  test("format illisible par la page : converti en MP4, la vidéo du projet est remplacée", async () => {
    const c = contexteClaude([JSON.stringify(FICHE)]);
    const mp4 = new Blob([new Uint8Array([9, 9, 9, 9, 9])]);
    let essais = 0;
    await analyserReferenceWeb(c, VIDEO, {
      detecter: async (v) => { if (essais++ === 0) throw new ErreurVideoReference("illisible", "illisible"); expect(v).toBe(mp4); return detection(); },
      convertir: async () => mp4,
    });
    expect((await c.s.lire("film", VIDEO_REFERENCE))!.size).toBe(5);
  });

  test("illisible sans conversion possible, ou trop longue : l'erreur remonte telle quelle", async () => {
    const c = contexteClaude([]);
    await expect(analyserReferenceWeb(c, VIDEO, { detecter: async () => { throw new ErreurVideoReference("illisible", "Cette vidéo ne se lit pas dans le navigateur : importe-la en MP4 (H.264)."); } })).rejects.toThrow("importe-la en MP4");
    await expect(analyserReferenceWeb(c, VIDEO, { detecter: async () => { throw new ErreurVideoReference("trop-longue", "trop longue"); }, convertir: async () => VIDEO })).rejects.toThrow("trop longue");
  });
});

describe("fichier importé", () => {
  test("posé dans le projet", async () => {
    const c = ctx(fauxService().f);
    await poserFichierReference(c, VIDEO);
    expect((await c.s.lire("film", VIDEO_REFERENCE))!.size).toBe(VIDEO.size);
  });
  test("plus de 150 Mo : refusé avec le moyen de s'en sortir", async () => {
    const c = ctx(fauxService().f);
    const gros = { size: 151 * 1048576 } as Blob;
    const e = await poserFichierReference(c, gros).catch((x) => x);
    expect(e.message).toBe("La vidéo de référence dépasse 150 Mo : coupe-la, ou importe un extrait.");
    expect(await c.s.lire("film", VIDEO_REFERENCE)).toBeNull();
  });
});

describe("coupes d'après les différences entre images", () => {
  const m = (t: number, d: number) => ({ t, d });
  test("seules les fortes différences sont des coupes", () => {
    expect(coupesDepuisDifferences([m(0.4, 0.02), m(0.8, 0.5), m(1.2, 0.03), m(1.6, 0.45), m(2, 0.3)])).toEqual([0.8, 1.6]);
  });
  test("un fondu sur deux mesures de suite ne compte qu'une fois, à la plus forte", () => {
    expect(coupesDepuisDifferences([m(0.4, 0.4), m(0.8, 0.6), m(1.2, 0.02)])).toEqual([0.8]);
  });
  test("rien au-dessus du seuil : un seul plan", () => expect(coupesDepuisDifferences([m(0.4, 0.05), m(0.8, 0.3)])).toEqual([]));
});

describe("histogrammes de couleurs", () => {
  const image = (r: number, g: number, b: number, n = 100) => Uint8ClampedArray.from(Array.from({ length: n }, () => [r, g, b, 255]).flat());
  test("somme 1, distance nulle entre deux images semblables, maximale sans couleur commune", () => {
    const rouge = histogrammeCouleurs(image(250, 10, 10)), rouge2 = histogrammeCouleurs(image(240, 30, 20)), bleu = histogrammeCouleurs(image(10, 10, 250));
    expect(rouge.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(distanceHistogrammes(rouge, rouge2)).toBe(0); // même classe de couleur
    expect(distanceHistogrammes(rouge, bleu)).toBeCloseTo(1);
  });
  test("moitié des pixels qui changent de couleur : distance 0,5", () => {
    const moitie = Uint8ClampedArray.from([...image(250, 10, 10, 50), ...image(10, 10, 250, 50)]);
    expect(distanceHistogrammes(histogrammeCouleurs(image(250, 10, 10)), histogrammeCouleurs(moitie))).toBeCloseTo(0.5);
  });
});
