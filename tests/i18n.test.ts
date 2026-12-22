// Lot 1.4 : langue de l'interface (réglage, puis langue du système), formats de nombres, montants et dates.
import { describe, expect, test } from "bun:test";
import { choisirLangue, dateRelative, formaterDate, formaterMontant, formaterNombre, langueDuSysteme, lireReglageLangue } from "../src/i18n/langue";

describe("choix de la langue de l'interface", () => {
  test("langue du système : la première reconnue, anglais si aucune", () => {
    expect(langueDuSysteme(["fr-FR", "en-US"])).toBe("fr");
    expect(langueDuSysteme(["fr"])).toBe("fr");
    expect(langueDuSysteme(["en-GB", "fr-FR"])).toBe("en");
    expect(langueDuSysteme(["de-DE", "fr-CH"])).toBe("fr");
    expect(langueDuSysteme(["de-DE", "it"])).toBe("en");
    expect(langueDuSysteme([])).toBe("en");
    expect(langueDuSysteme(["FR-be"])).toBe("fr");
  });

  test("réglage : fr ou en l'emporte, auto ou illisible suit le système", () => {
    expect(choisirLangue("en", ["fr-FR"])).toBe("en");
    expect(choisirLangue("fr", ["en-US"])).toBe("fr");
    expect(choisirLangue("auto", ["fr-FR"])).toBe("fr");
    expect(choisirLangue(null, ["en-US"])).toBe("en");
    expect(choisirLangue("klingon", ["fr-FR"])).toBe("fr");
    expect(lireReglageLangue("en")).toBe("en");
    expect(lireReglageLangue(undefined)).toBe("auto");
    expect(lireReglageLangue("de")).toBe("auto");
  });
});

describe("formats", () => {
  test("nombres : virgule en français (comme avant), point en anglais", () => {
    expect(formaterNombre(3.2, "fr", 1)).toBe("3,2");
    expect(formaterNombre(3, "fr", 1)).toBe("3,0");
    expect(formaterNombre(3.25, "en", 2)).toBe("3.25");
    expect(formaterNombre(12, "en")).toBe("12");
  });

  test("montants : « 0,09 € » en français, « €0.09 » en anglais", () => {
    expect(formaterMontant(0.09, "EUR", "fr")).toBe("0,09 €");
    expect(formaterMontant(1.2, "USD", "fr")).toBe("1,20 $");
    expect(formaterMontant(0.09, "EUR", "en")).toBe("€0.09");
    expect(formaterMontant(1.2, "USD", "en")).toBe("$1.20");
    expect(formaterMontant(3, "GBP", "en")).toBe("3.00 GBP");
    expect(formaterMontant(3, "GBP", "fr")).toBe("3,00 GBP");
  });

  test("dates : relatives sur la semaine, puis jour et mois", () => {
    const maintenant = new Date(2026, 11, 8, 15).getTime();
    const jour = 86_400_000;
    expect(dateRelative(maintenant - 1000, "fr", maintenant)).toBe("aujourd’hui");
    expect(dateRelative(maintenant - jour, "fr", maintenant)).toBe("hier");
    expect(dateRelative(maintenant - 3 * jour, "fr", maintenant)).toBe("il y a 3 jours");
    expect(dateRelative(maintenant - 1000, "en", maintenant)).toBe("today");
    expect(dateRelative(maintenant - jour, "en", maintenant)).toBe("yesterday");
    expect(dateRelative(maintenant - 3 * jour, "en", maintenant)).toBe("3 days ago");
    const loin = new Date(2026, 9, 2).getTime();
    expect(dateRelative(loin, "fr", maintenant)).toBe(new Date(loin).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }));
    expect(dateRelative(loin, "en", maintenant)).toBe("Oct 2");
  });

  test("date et heure courtes", () => {
    const d = new Date(2026, 11, 8, 14, 5);
    expect(formaterDate(d, "fr")).toBe(d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }));
    expect(formaterDate(d.toISOString(), "en")).toBe("12/8/26, 2:05 PM");
  });
});

describe("textes du studio", async () => {
  const { fr } = await import("../ui/src/i18n/fr");
  const { en } = await import("../ui/src/i18n/en");
  // Toutes les feuilles : textes, et fonctions appelées avec des valeurs d'essai.
  const feuilles = (o: unknown, chemin = ""): [string, unknown][] =>
    o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => feuilles(v, `${chemin}.${k}`)) : [[chemin, o]];
  const essai = (v: unknown): string[] => {
    if (typeof v === "string") return [v];
    if (Array.isArray(v)) return v.flatMap(essai);
    if (typeof v === "function") return [1, 2].flatMap((n) => essai(v(n, "x", "y")));
    return [];
  };

  test("le français et l'anglais ont les mêmes entrées, de même nature", () => {
    const f = new Map(feuilles(fr));
    const e = new Map(feuilles(en));
    // Les tables vides du français (modèles, musiques, transitions courtes…) se remplissent en anglais.
    for (const [k, v] of f) {
      if (v === null || (typeof v === "object" && v !== null && Object.keys(v).length === 0)) continue;
      expect([k, typeof e.get(k)]).toEqual([k, typeof v]);
    }
  });

  test("aucun texte anglais ne garde de français", () => {
    const FR = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|et|est|pour|avec|sans|dans|sur|au|aux|ou|ce|cette|pas|tes|ton)\b/i;
    const permis = new Set(["Français", "Motion-Studio/.env", "films/.corbeille", "ms bibliotheque valider"]);
    for (const [k, v] of feuilles(en)) for (const t of essai(v)) {
      const reste = [...permis].reduce((x, p) => x.replaceAll(p, ""), t);
      expect([k, reste.match(FR)?.[0] ?? null]).toEqual([k, null]);
    }
  });
});
