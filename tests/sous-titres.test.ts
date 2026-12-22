import { describe, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ecouterVoix, motsDuTexte, recaler, type Mot } from "../src/voix/mots";
import { aDesSousTitres, couleursSousTitres, decalerCartons, lignesDeSousTitres, parametresSousTitres, repartirLignes, versSrt, versVtt } from "../src/film/sous-titres-texte";
import { contraste } from "../src/etude/couleurs";

const mot = (texte: string, debut: number, fin: number): Mot => ({ texte, debut, fin });
const croissants = (m: Mot[]) => m.every((x, i) => x.fin >= x.debut && (i === 0 || x.debut >= m[i - 1].fin));

describe("recaler", () => {
  const connu = "Bonjour à tous, voici notre offre.";
  test("garde les mots et la ponctuation du texte connu", () => {
    const w = [mot("Bonjour", 0, 0.5), mot("a", 0.5, 0.6), mot("tous", 0.6, 0.9), mot("voici", 1, 1.3), mot("notre", 1.3, 1.6), mot("offre", 1.6, 2)];
    const r = recaler(w, connu);
    expect(r.map((x) => x.texte)).toEqual(["Bonjour", "à", "tous,", "voici", "notre", "offre."]);
    expect(r[3].debut).toBe(1);
    expect(r[5].fin).toBe(2);
  });
  test("mot mal entendu : il prend le temps du mot entendu", () => {
    const w = [mot("Bonjour", 0, 0.5), mot("a", 0.5, 0.6), mot("tous", 0.6, 0.9), mot("voila", 1, 1.3), mot("notre", 1.3, 1.6), mot("offre", 1.6, 2)];
    const r = recaler(w, connu);
    expect(r[3]).toEqual({ texte: "voici", debut: 1, fin: 1.3 });
  });
  test("mot manquant : temps interpolés entre voisins", () => {
    const w = [mot("Bonjour", 0, 0.5), mot("tous", 1, 1.4), mot("voici", 1.4, 1.8), mot("notre", 1.8, 2.1), mot("offre", 2.1, 2.5)];
    const r = recaler(w, connu);
    expect(r).toHaveLength(6);
    expect(r[1].texte).toBe("à");
    expect(r[1].debut).toBeGreaterThanOrEqual(0.5);
    expect(r[1].fin).toBeLessThanOrEqual(1);
    expect(croissants(r)).toBe(true);
  });
  test("mot en trop entendu : ignoré", () => {
    const w = [mot("Bonjour", 0, 0.5), mot("euh", 0.5, 0.7), mot("à", 0.7, 0.8), mot("tous", 0.8, 1.1), mot("voici", 1.2, 1.5), mot("notre", 1.5, 1.8), mot("offre", 1.8, 2.2)];
    const r = recaler(w, connu);
    expect(r.map((x) => x.texte)).toHaveLength(6);
    expect(r[1].debut).toBe(0.7);
    expect(croissants(r)).toBe(true);
  });
  test("rien entendu : les mots se partagent la durée", () => {
    const r = recaler([], connu, 3);
    expect(r).toHaveLength(6);
    expect(r[5].fin).toBeCloseTo(3, 2);
    expect(croissants(r)).toBe(true);
  });
  test("un tiret seul se colle au mot précédent", () => {
    expect(motsDuTexte("Oui — vraiment")).toEqual(["Oui —", "vraiment"]);
  });
});

const parle = (texte: string, n = 0.4): ReturnType<typeof mots> => mots(texte, n);
function mots(texte: string, pas: number) {
  return texte.split(" ").map((t, i) => ({ texte: t, debut: i * pas, fin: (i + 1) * pas - 0.02 }));
}

describe("lignesDeSousTitres", () => {
  const phrase = "Voici notre nouvelle offre pour les artisans, simple et rapide. Elle change tout pour vous.";
  test("deux lignes au plus, de caracteresMax au plus", () => {
    for (const max of [32, 24]) {
      const c = lignesDeSousTitres(parle(phrase), { caracteresMax: max });
      for (const carton of c) {
        const textes = carton.mots.map((m) => m.texte);
        const lignes = repartirLignes(textes, max);
        expect(lignes.length).toBeLessThanOrEqual(2);
        for (const l of lignes) expect(l.map((i) => textes[i]).join(" ").length).toBeLessThanOrEqual(max);
      }
      expect(c.flatMap((x) => x.mots.map((m) => m.texte)).join(" ")).toBe(phrase);
    }
  });
  test("coupe après le point", () => {
    const c = lignesDeSousTitres(parle(phrase), { caracteresMax: 32 });
    expect(c.some((x) => x.mots[x.mots.length - 1].texte === "rapide.")).toBe(true);
  });
  test("carton d'au moins 0,8 s, sans chevaucher le suivant", () => {
    const c = lignesDeSousTitres(parle("Oui. Non. Peut-être. Bien sûr.", 0.3), { caracteresMax: 32 });
    c.forEach((x, i) => {
      expect(x.fin - x.debut).toBeGreaterThanOrEqual(0.8 - 1e-9);
      if (i) expect(x.debut).toBeGreaterThanOrEqual(c[i - 1].fin - 1e-9);
    });
  });
  test("décalage", () => {
    const c = decalerCartons(lignesDeSousTitres(parle("Un deux trois"), { caracteresMax: 32 }), 0.25);
    expect(c[0].debut).toBeCloseTo(0.25);
    expect(c[0].mots[0].debut).toBeCloseTo(0.25);
  });
});

describe("SRT et VTT", () => {
  const cartons = lignesDeSousTitres(parle("Voici notre nouvelle offre pour les artisans. Merci."), { caracteresMax: 24 });
  test("SRT", () => {
    const s = versSrt(cartons, 24);
    expect(s.startsWith("1\n00:00:00,000 --> ")).toBe(true);
    expect(s).toContain("\n2\n");
  });
  test("VTT", () => {
    const v = versVtt(cartons, 24);
    expect(v.startsWith("WEBVTT\n\n00:00:00.000 --> ")).toBe(true);
  });
  test("horodatage heures", () => {
    expect(versSrt([{ debut: 3725.5, fin: 3726, mots: [{ texte: "x", debut: 3725.5, fin: 3726 }] }])).toContain("01:02:05,500 --> 01:02:06,000");
  });
});

describe("couleurs et placement", () => {
  test("texte et accent lisibles sur la pastille", () => {
    for (const da of [
      { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" },
      { fond: "#0b0b0f", texte: "#f5f5f5", accent: "#3b82f6" },
      { fond: "#fff7d6", texte: "#fde68a", accent: "#fcd34d" },
    ]) {
      const c = couleursSousTitres(da);
      expect(contraste(c.texte, c.pastille)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(c.accent, c.pastille)).toBeGreaterThanOrEqual(3);
    }
  });
  test("la pastille se détache du fond du film (sombre sur un fond clair, claire sur un fond sombre)", () => {
    const clair = couleursSousTitres({ fond: "#fafafc", texte: "#16161d", accent: "#3b46c4" });
    expect(contraste(clair.pastille, "#fafafc")).toBeGreaterThanOrEqual(7);
    expect(contraste(clair.accent, clair.pastille)).toBeGreaterThanOrEqual(3);
    const sombre = couleursSousTitres({ fond: "#0b0b0f", texte: "#f5f5f5", accent: "#3b82f6" });
    expect(contraste(sombre.pastille, "#0b0b0f")).toBeGreaterThanOrEqual(7);
  });
  test("bande sûre en vertical", () => {
    const v = parametresSousTitres("vertical", 1920);
    expect(v.bas).toBeGreaterThanOrEqual(384);
    expect(v.caracteresMax).toBe(24);
    expect(parametresSousTitres("paysage", 1080).caracteresMax).toBe(32);
    for (const f of ["paysage", "portrait", "carre", "vertical"] as const) {
      const t = parametresSousTitres(f, 1080).taille;
      expect(t).toBeGreaterThanOrEqual(40);
      expect(t).toBeLessThanOrEqual(56);
    }
  });
});

describe("whisper réel", () => {
  test("say Thomas puis whisper : mots recalés croissants, dans la durée", () => {
    const dossier = "/private/tmp/ms-test-sous-titres";
    rmSync(dossier, { recursive: true, force: true });
    mkdirSync(dossier, { recursive: true });
    const aiff = join(dossier, "v.aiff");
    const texte = "Bonjour à tous, voici notre nouvelle offre pour les artisans.";
    expect(Bun.spawnSync(["say", "-v", "Thomas", "-o", aiff, texte]).exitCode).toBe(0);
    const duree = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", aiff]).stdout.toString());
    const r = recaler(ecouterVoix(aiff, join(dossier, "w")), texte, duree);
    expect(r.map((x) => x.texte)).toEqual(motsDuTexte(texte));
    expect(croissants(r)).toBe(true);
    expect(r[0].debut).toBeGreaterThanOrEqual(0);
    expect(r[r.length - 1].fin).toBeLessThanOrEqual(duree + 0.5);
    expect(r[r.length - 1].fin - r[0].debut).toBeGreaterThan(duree * 0.5);
    rmSync(dossier, { recursive: true, force: true });
  }, 120000);
});

test("un film a des sous-titres par ses voix off ou par une prise face caméra (export du calque)", () => {
  const mot = { mot: "Bonjour", debut: 0, fin: 0.4 };
  expect(aDesSousTitres({ scenes: [{ type: "accroche", voix: { texte: "Bonjour", mots: [mot] } }] } as never)).toBe(true);
  expect(aDesSousTitres({ scenes: [{ type: "facecam", mots: [mot] }] } as never)).toBe(true);
  expect(aDesSousTitres({ scenes: [{ type: "facecam", mots: [] }, { type: "accroche", voix: { texte: "x" } }] } as never)).toBe(false);
});

// Premier usage, défaut 10 : « pour les entrepreneurs et les / freelances », « et bien / d'autres ».
describe("sous-titres : coupes aux groupes de mots naturels", () => {
  const LIAISON = /^(le|la|les|l'|un|une|des|du|de|d'|au|aux|à|et|ou|en|pour|par|sur|avec|sans|dans|que|qui|ce|ces|son|sa|ses|bien|très)$/i;
  const cartonsDe = (texte: string, max = 32) => lignesDeSousTitres(parle(texte), { caracteresMax: max });
  const lignesDe = (c: { mots: { texte: string }[] }, max = 32) => {
    const t = c.mots.map((m) => m.texte);
    return repartirLignes(t, max).map((l) => l.map((i) => t[i]));
  };

  test("un carton ne finit pas sur un mot outil quand il peut l'éviter", () => {
    const phrases = [
      "SaaS Radar teste les outils pour les entrepreneurs et les freelances, avec une méthode publique.",
      "On cherche par besoin : productivité, marketing, automatisation, et bien d'autres.",
      "Chaque fiche donne un avis honnête et propose des alternatives pour comparer avant de s'abonner.",
    ];
    for (const p of phrases) for (const max of [32, 24]) {
      const c = cartonsDe(p, max);
      expect(c.flatMap((x) => x.mots.map((m) => m.texte)).join(" ")).toBe(p);
      for (const x of c.slice(0, -1)) expect(x.mots.at(-1)!.texte).not.toMatch(LIAISON);
    }
  });

  test("dans un carton, la ligne ne se coupe pas après un mot outil ; elle préfère la ponctuation", () => {
    for (const x of cartonsDe("SaaS Radar teste les outils pour les entrepreneurs et les freelances, avec une méthode publique.")) {
      const l = lignesDe(x);
      if (l.length === 2) expect(l[0].at(-1)).not.toMatch(LIAISON);
    }
    const c = cartonsDe("Productivité, marketing, automatisation, et bien d'autres.");
    const toutes = c.flatMap((x) => lignesDe(x).map((l) => l.join(" ")));
    expect(toutes.some((l) => l.endsWith("bien"))).toBe(false);
    expect(toutes.some((l) => l.startsWith("d'autres"))).toBe(false);
  });

  test("repartirLignes équilibre deux lignes sans dépasser le maximum", () => {
    const t = "Le guide des outils pour les freelances et les TPE".split(" ");
    const l = repartirLignes(t, 32);
    expect(l.length).toBe(2);
    for (const x of l) expect(x.map((i) => t[i]).join(" ").length).toBeLessThanOrEqual(32);
    expect(t[l[0].at(-1)!]).not.toMatch(LIAISON);
  });
});
