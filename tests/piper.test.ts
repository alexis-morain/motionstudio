// Lot 0.6 : voix gratuite Piper, parties pures (manifeste des modèles, empreintes, découpage, lexique, crédits, réglage).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { creditVoixGratuite, decouperTexte, empreinteSha256, MODELES_PIPER, modelePiper, urlFichierModele, verifierFichier } from "../src/voix/piper-modeles";
import { ErreurVoix, reglageVoixGratuite, VOIX_GRATUITE, voixPiper } from "../src/voix/gratuite";
import { idsDepuisPhonemes } from "../src/voix/piper-ids";
import { creditsFilm } from "../src/film/credits";
import { debitVoix } from "../src/storyboard/controles";

describe("manifeste des modèles Piper", () => {
  test("deux voix : français siwis (CC BY, crédit) et anglais john (domaine public)", () => {
    expect(Object.keys(MODELES_PIPER).sort()).toEqual(["en_US-john-medium", "fr_FR-siwis-medium"]);
    expect(modelePiper("fr_FR-siwis-medium").licence).toBe("CC BY 4.0");
    expect(modelePiper("fr_FR-siwis-medium").credit).toMatch(/SIWIS.*CC BY 4\.0/);
    expect(modelePiper("en_US-john-medium").credit).toBeNull();
    for (const m of Object.values(MODELES_PIPER)) {
      expect(m.fichiers.length).toBe(2);
      for (const f of m.fichiers) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(() => modelePiper("fr_FR-mls-medium")).toThrow(ErreurVoix);
  });

  test("les fichiers du dossier modeles-voix (s'ils sont là) ont la taille et l'empreinte du manifeste", async () => {
    const dossier = join(import.meta.dir, "../modeles-voix");
    for (const m of Object.values(MODELES_PIPER)) {
      for (const f of m.fichiers) {
        const chemin = join(dossier, f.nom);
        if (!existsSync(chemin)) continue; // téléchargés hors git (README de la session)
        const octets = readFileSync(chemin);
        expect(octets.length).toBe(f.octets);
        expect(await empreinteSha256(octets)).toBe(f.sha256);
      }
    }
  });

  test("empreinte vérifiée : un fichier altéré ou tronqué est refusé avec un message clair", async () => {
    const octets = new TextEncoder().encode("bonjour");
    const bonne = { nom: "x.onnx", octets: 7, sha256: await empreinteSha256(octets) };
    await verifierFichier(octets, bonne);
    await expect(verifierFichier(new TextEncoder().encode("bonjouR"), bonne)).rejects.toThrow(/empreinte/);
    await expect(verifierFichier(octets.slice(0, 3), bonne)).rejects.toThrow(/incomplet|taille/);
  });

  test("adresse d'un fichier : base avec ou sans barre finale, nom encodé", () => {
    expect(urlFichierModele("/voix/", "fr_FR-siwis-medium.onnx")).toBe("/voix/fr_FR-siwis-medium.onnx");
    expect(urlFichierModele("https://s.exemple/v1/voix-modeles", "a b.onnx")).toBe("https://s.exemple/v1/voix-modeles/a%20b.onnx");
  });
});

describe("texte dit", () => {
  test("une phrase courte reste entière", () => {
    expect(decouperTexte("Bonjour à tous.")).toEqual(["Bonjour à tous."]);
    expect(decouperTexte("   ")).toEqual([]);
  });
  test("un long texte est coupé aux phrases, jamais au milieu d'un mot", () => {
    const phrase = "Voici une phrase assez longue pour remplir la place. ";
    const morceaux = decouperTexte(phrase.repeat(20), 400);
    expect(morceaux.length).toBeGreaterThan(2);
    for (const m of morceaux) { expect(m.length).toBeLessThanOrEqual(400); expect(m.endsWith(".")).toBe(true); }
    expect(morceaux.join(" ")).toBe(phrase.repeat(20).trim());
  });
  test("une phrase plus longue que la limite est coupée entre deux mots", () => {
    const mots = Array.from({ length: 120 }, (_, i) => `mot${i}`).join(" ");
    const morceaux = decouperTexte(mots, 100);
    for (const m of morceaux) expect(m.length).toBeLessThanOrEqual(100);
    expect(morceaux.join(" ")).toBe(mots);
  });
});

describe("réglage de la voix gratuite", () => {
  test("rempli : Piper, siwis en français, john en anglais", () => {
    const r = reglageVoixGratuite();
    expect(VOIX_GRATUITE).not.toBeNull();
    expect(r.moteur).toBe("piper");
    if (r.moteur !== "piper") throw new Error("Piper attendu");
    expect(voixPiper(r, "fr")).toBe("fr_FR-siwis-medium");
    expect(voixPiper(r, "fr-FR")).toBe("fr_FR-siwis-medium");
    expect(voixPiper(r, "en")).toBe("en_US-john-medium");
    expect(() => voixPiper(r, "de")).toThrow(/pas de voix gratuite/);
  });
});

describe("crédits du film", () => {
  const musique = { credit: "Musique X (CC BY)" };
  test("musique seule : la ligne d'avant, inchangée", () => {
    expect(creditsFilm({ musique, voixOff: null })).toBe("Musique : Musique X (CC BY)\n");
  });
  test("voix gratuite en français : le crédit de siwis suit celui de la musique", () => {
    const t = creditsFilm({ musique, voixOff: { moteur: "gratuite", voix: "defaut" }, langue: "fr" })!;
    expect(t).toContain("Musique : Musique X (CC BY)");
    expect(t).toMatch(/SIWIS/);
    expect(t.endsWith("\n")).toBe(true);
  });
  test("voix gratuite en anglais (domaine public), voix du Mac, ElevenLabs : rien à ajouter", () => {
    expect(creditsFilm({ musique: null, voixOff: { moteur: "gratuite", voix: "defaut" }, langue: "en" })).toBeNull();
    expect(creditsFilm({ musique: null, voixOff: { moteur: "mac", voix: "Thomas" } })).toBeNull();
    expect(creditVoixGratuite("en")).toBeNull();
    expect(creditVoixGratuite("fr")).toMatch(/Piper/);
  });
});

describe("débit de la voix gratuite", () => {
  test("une valeur mesurée, pas le repli", () => {
    const d = debitVoix({ moteur: "gratuite", voix: "defaut" });
    expect(d).toBeGreaterThan(1.5);
    expect(d).toBeLessThan(4);
    expect(JSON.parse(readFileSync(join(import.meta.dir, "../src/voix/debits.json"), "utf8"))["gratuite:defaut"]).toBe(d);
  });
});

describe("identifiants des phonèmes d'après la table du modèle", () => {
  const exemples = JSON.parse(readFileSync(join(import.meta.dir, "fixtures/piper-phonemes.json"), "utf8")) as Record<string, { texte: string; phonemes: string[]; ids: number[] }[]>;
  for (const [voix, liste] of Object.entries(exemples)) {
    test(`${voix} : même suite que le phonétiseur de Piper`, () => {
      const table = JSON.parse(readFileSync(join(import.meta.dir, `fixtures/piper/${voix}.onnx.json`), "utf8")).phoneme_id_map;
      for (const e of liste) expect(idsDepuisPhonemes(e.phonemes, table)).toEqual(e.ids);
    });
  }
  test("un phonème inconnu du modèle est sauté", () => {
    const table = { "^": [1], "$": [2], "_": [0], a: [5] };
    expect(idsDepuisPhonemes(["a", "?", "a"], table)).toEqual([1, 0, 5, 0, 5, 0, 2]);
  });
});

describe("pose des modèles dans R2 (script, simulation)", () => {
  test("fichiers contrôlés, commandes prévues par fichier, rien de lancé", async () => {
    const { planifierDepot } = await import("../service/scripts/poser-modeles-voix");
    const { plan, erreurs } = await planifierDepot(join(import.meta.dir, "../modeles-voix"), "motion-studio-voix", "--remote");
    if (!existsSync(join(import.meta.dir, "../modeles-voix/fr_FR-siwis-medium.onnx"))) { expect(erreurs.length).toBe(4); return; } // modèles hors git
    expect(erreurs).toEqual([]);
    expect(plan.map((p) => p.cle).sort()).toEqual(["voix/en_US-john-medium.onnx", "voix/en_US-john-medium.onnx.json", "voix/fr_FR-siwis-medium.onnx", "voix/fr_FR-siwis-medium.onnx.json"]);
    expect(plan[0].commande[0]).toMatch(/^wrang/);
    expect(plan[0].commande.slice(1, 5)).toEqual(["r2", "object", "put", `motion-studio-voix/${plan[0].cle}`]);
    expect(plan[0].commande).toContain("--remote");
  });
  test("un fichier altéré ou absent bloque le dépôt", async () => {
    const { planifierDepot } = await import("../service/scripts/poser-modeles-voix");
    const { plan, erreurs } = await planifierDepot("/x", "b", "--local", (c) => (c.endsWith("siwis-medium.onnx") ? new Uint8Array(10) : c.endsWith("john-medium.onnx.json") ? null : null));
    expect(plan).toEqual([]);
    expect(erreurs.some((e) => /octets au lieu de/.test(e))).toBe(true);
    expect(erreurs.some((e) => /absent/.test(e))).toBe(true);
  });
});

describe("voix par défaut selon la plateforme", () => {
  test("Windows : la voix gratuite ; Mac et autres : la voix du Mac", async () => {
    const { voixParDefaut } = await import("../src/voix/gratuite");
    expect(voixParDefaut("win32")).toEqual({ moteur: "gratuite", voix: "defaut" });
    expect(voixParDefaut("darwin")).toEqual({ moteur: "mac", voix: "Thomas" });
    expect(voixParDefaut("linux")).toEqual({ moteur: "mac", voix: "Thomas" });
  });
});

describe("CREDITS.txt dans le studio web", () => {
  test("un rendu enregistre les crédits (et les copie dans sa version) ; sans crédit, le fichier disparaît", async () => {
    const { enregistrerRendu } = await import("../src/stockage/projets");
    const { stockageMemoire } = await import("../src/stockage/stockage");
    const s = stockageMemoire();
    const film = { format: "16:9" } as never;
    await enregistrerRendu(s, "demo", film, new Blob(["v"]), {}, "Voix off : Piper…\n");
    expect(await s.lire("demo", "CREDITS.txt")!.then((b) => b!.text())).toBe("Voix off : Piper…\n");
    expect(await s.lire("demo", "rendus/v1/CREDITS.txt")!.then((b) => b!.text())).toBe("Voix off : Piper…\n");
    await enregistrerRendu(s, "demo", film, new Blob(["v"]), {}, null);
    expect(await s.lire("demo", "CREDITS.txt")).toBeNull();
    expect(await s.lire("demo", "rendus/v2/CREDITS.txt")).toBeNull();
  });
});
