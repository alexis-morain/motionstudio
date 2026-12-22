// Projet libre : le jeton signé (Ed25519) ne sert plus qu'au service facultatif (service/) ; la décision du rendu est
// toujours « sans filigrane, sans limite », quel que soit le contexte (moteur des sources, app, studio web, version
// publique). Pur, sans réseau.
import { describe, expect, test } from "bun:test";
import { genererClesForfait, signerJeton, verifierJeton, type ContenuJeton } from "../src/forfait/jeton";
import { appliquerForfait, decisionForfait, LIMITES_SANS_FORFAIT, verifierDemandesLocales } from "../src/forfait/decision";
import type { Limites } from "../src/forfait/limites";
import { regleDuRendu, verifierTravail } from "../src/forfait/moteur";
import { FORMATS_FILM, QUALITES_FILM } from "../src/forfait/limites";

const PAYANT: Limites = { forfait: "solo", filigrane: false, dureeMaxSecondes: 120, marques: 1, lots: false, formats: ["16:9", "4:5", "1:1", "9:16"], qualites: ["720p", "1080p", "4k"], qualiteMaximale: true };
const GRATUIT: Limites = { forfait: "decouverte", filigrane: true, dureeMaxSecondes: 30, marques: 0, lots: false, formats: ["16:9", "9:16"], qualites: ["720p"], qualiteMaximale: false };
const APPAREIL = "cle-publique-de-cet-appareil";
const contenu = (l: Limites, o: Partial<ContenuJeton> = {}): ContenuJeton => ({ v: 1, compte: "c1", appareil: APPAREIL, limites: l, emis: "2026-12-08T10:00:00.000Z", expire: "2026-12-15T10:00:00.000Z", ...o });
const LE_9 = new Date("2026-12-09T10:00:00.000Z");

describe("jeton de forfait", () => {
  test("signé par la clé privée, vérifié par la clé publique ; contenu rendu tel quel", async () => {
    const { privee, publique } = await genererClesForfait();
    const j = await signerJeton(contenu(PAYANT), privee);
    expect(j).toMatch(/^ms1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(await verifierJeton(j, publique, LE_9)).toEqual({ ok: true, contenu: contenu(PAYANT) });
  });

  test("refusé : autre clé, contenu modifié, signature recollée, expiré, illisible", async () => {
    const a = await genererClesForfait();
    const b = await genererClesForfait();
    const j = await signerJeton(contenu(GRATUIT), a.privee);
    expect((await verifierJeton(j, b.publique, LE_9)).ok).toBe(false);
    // Le client change « filigrane » dans le contenu et garde la signature : refusé.
    const [, p, s] = j.split(".");
    const triche = JSON.parse(Buffer.from(p, "base64url").toString());
    triche.limites = PAYANT;
    const modifie = `ms1.${Buffer.from(JSON.stringify(triche)).toString("base64url")}.${s}`;
    expect(await verifierJeton(modifie, a.publique, LE_9)).toMatchObject({ ok: false, raison: expect.stringMatching(/signature/) });
    expect(await verifierJeton(j, a.publique, new Date("2026-12-16T00:00:00.000Z"))).toMatchObject({ ok: false, raison: expect.stringMatching(/expiré/) });
    for (const x of ["", "ms1.", "ms1.a.b", "ms2.x.y", "n'importe quoi"]) expect((await verifierJeton(x, a.publique, LE_9)).ok).toBe(false);
    expect((await verifierJeton(j, "pas-une-cle", LE_9)).ok).toBe(false);
  });
});

describe("décision du rendu (projet libre)", () => {
  const CONTEXTES = [
    { public: false },
    { public: true },
    { public: true, jeton: null, clePublique: null },
    { public: true, jeton: "ms1.faux.faux", clePublique: "A".repeat(43), appareil: APPAREIL },
    { public: true, jeton: "n'importe quoi", dateVue: "2099-01-01T00:00:00.000Z" },
    { public: true, modeClaude: "cle" },
  ];

  test("toujours sans filigrane et sans limite, quel que soit le contexte", async () => {
    for (const c of CONTEXTES) {
      const d = await decisionForfait(c, LE_9);
      expect(d.filigrane, JSON.stringify(c)).toBe(false);
      expect(d.limites).toEqual(LIMITES_SANS_FORFAIT);
    }
    expect((await decisionForfait()).filigrane).toBe(false);
  });

  test("les limites ouvrent tous les formats, 720p, 1080p et 4K, la qualité maximale, les lots, les marques et 2 min", async () => {
    const { limites } = await decisionForfait({ public: true }, LE_9);
    expect(limites.formats).toEqual([...FORMATS_FILM]);
    expect(limites.qualites).toEqual([...QUALITES_FILM]);
    expect(limites.qualites).toEqual(["720p", "1080p", "4k"]);
    expect(limites.qualiteMaximale).toBe(true);
    expect(limites.lots).toBe(true);
    expect(limites.marques).toBeNull();
    expect(limites.dureeMaxSecondes).toBeGreaterThanOrEqual(120);
  });

  test("une demande de rendu n'est jamais refusée ni ramenée : tous formats, 4K, 10 min, export définitif", () => {
    for (const format of FORMATS_FILM) {
      expect(appliquerForfait(LIMITES_SANS_FORFAIT, { format, qualite: "4k", duree: 600, captureHtml: true })).toEqual({ qualite: "4k", refus: [], notes: [] });
    }
    expect(verifierDemandesLocales(LIMITES_SANS_FORFAIT, { lot: true, marques: 40 })).toEqual([]);
  });

  test("règle du moteur : sans filigrane, qualité demandée gardée, même en version publique avec un faux jeton", async () => {
    const film = { format: "9:16", scenes: [{ type: "titre", duree: 5 }] } as never;
    const r = await regleDuRendu(film, "1080p", { contexte: { public: true, jeton: "ms1.faux.faux", clePublique: "A".repeat(43) } });
    expect(r).toMatchObject({ filigrane: false, qualite: "1080p", notes: [] });
    expect(await regleDuRendu(film, "4k")).toMatchObject({ filigrane: false, qualite: "4k" });
    await expect(verifierTravail({ lot: true, marques: 12 }, { public: true })).resolves.toBeUndefined();
  });

  test("les limites du gratuit restent décrites pour le service facultatif (service/), mais ne s'appliquent plus", () => {
    expect(appliquerForfait(GRATUIT, { format: "16:9", qualite: "1080p", duree: 25 }).qualite).toBe("720p"); // règle pure, utilisée par service/
    expect(appliquerForfait(PAYANT, { format: "1:1", qualite: "4k", duree: 110, captureHtml: true })).toEqual({ qualite: "4k", refus: [], notes: [] });
  });
});
