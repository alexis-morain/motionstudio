import { describe, expect, test } from "bun:test";
import { contraste } from "../src/etude/couleurs";
import { melange } from "../src/film/charte";
import { couleursSousTitres } from "../src/film/sous-titres-texte";
import { couleurRideau, fondsDeTransition, scenesFortes, themesFort, themeDeScene, appliquerTheme } from "../src/film/temps-fort";

const bleu = { fond: "#ffffff", texte: "#111827", accent: "#3b4fd8" };
const sc = (type: string, extra: object = {}) => ({ type, duree: 4, ...extra }) as never;
const film6 = (extra: object = {}) => ({
  da: { ...bleu, police: null, logo: null, logoFond: null },
  scenes: ["accroche", "site", "graphique", "appareils", "points", "fin"].map((t) => sc(t)),
  ...extra,
}) as never;

describe("thèmes de temps fort : contraste réel", () => {
  test("accent soutenu : fond accent plein, texte clair, accent remplacé par le texte", () => {
    const [t] = themesFort(bleu);
    expect(t.origine).toBe("accent");
    expect(t.fond).toBe("#3b4fd8");
    expect(contraste(t.texte, t.fond)).toBeGreaterThanOrEqual(4.5);
    expect(t.accent).toBe(t.texte);
  });
  test("tous les thèmes respectent 4,5:1 (texte), 3:1 (texte secondaire à 80 %, accent) et le surlignage lisible", () => {
    for (const da of [bleu, { fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" }, { fond: "#0b0b0f", texte: "#f5f5f5", accent: "#a3e635" },
      { fond: "#ffffff", texte: "#222222", accent: "#ffd400" }, { fond: "#ffffff", texte: "#222222", accent: "#10b981" }]) {
      for (const t of themesFort(da)) {
        expect(contraste(t.texte, t.fond)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(melange(t.fond, t.texte, 0.8), t.fond)).toBeGreaterThanOrEqual(3);
        expect(contraste(t.accent, t.fond)).toBeGreaterThanOrEqual(3);
        expect(contraste(t.texte, melange(t.fond, t.accent, 0.3))).toBeGreaterThanOrEqual(3);
        expect(contraste(t.fond, da.fond)).toBeGreaterThanOrEqual(2);
      }
    }
  });
  test("accent pâle : pas de fond accent, l'encre prend le relais", () => {
    const th = themesFort({ fond: "#ffffff", texte: "#222222", accent: "#ffe44d" });
    expect(th.length).toBeGreaterThan(0);
    expect(th.every((t) => t.origine !== "accent")).toBe(true);
    expect(th[0].fond).toBe("#222222");
  });
  test("encre : l'accent reste quand il se voit sur l'encre, sinon couleur de remplacement", () => {
    const vif = themesFort({ fond: "#ffffff", texte: "#111111", accent: "#ffe44d" }).find((t) => t.origine === "encre")!;
    expect(vif.accent).toBe("#ffe44d");
    const sombreSurSombre = themesFort({ fond: "#ffffff", texte: "#111111", accent: "#1a1a40" }).find((t) => t.origine === "encre")!;
    expect(contraste(sombreSurSombre.accent, sombreSurSombre.fond)).toBeGreaterThanOrEqual(3);
  });
  test("thème .dark du site : utilisé quand il existe et passe", () => {
    const th = themesFort({ ...bleu, accent: "#ffe44d", sombre: { fond: "#0f172a", texte: "#e2e8f0", accent: "#38bdf8" } });
    const s = th.find((t) => t.origine === "sombre")!;
    expect(s.fond).toBe("#0f172a");
    expect(s.accent).toBe("#38bdf8");
  });
  test(".dark sans lisibilité suffisante : écarté", () => {
    const th = themesFort({ ...bleu, sombre: { fond: "#0f172a", texte: "#1e293b" } });
    expect(th.find((t) => t.origine === "sombre")?.texte).not.toBe("#1e293b");
  });
  test("aucun thème ne passe : liste vide, fond normal (gris moyen sans texte lisible)", () => {
    expect(themesFort({ fond: "#808080", texte: "#7a7a7a", accent: "#7d7d7d" })).toEqual([]);
  });
  test("logo : pastille de la couleur du site posée si le logo n'en a pas, gardée sinon", () => {
    const [t] = themesFort(bleu);
    expect(appliquerTheme({ ...bleu, logo: "logo.svg", logoFond: null } as never, t).logoFond).toBe("#ffffff");
    expect(appliquerTheme({ ...bleu, logo: "logo.svg", logoFond: "#111111" } as never, t).logoFond).toBe("#111111");
    expect(appliquerTheme({ ...bleu, logo: null, logoFond: null } as never, t).logoFond).toBeNull();
  });
  test("le texte secondaire d'une scène forte n'est plus celui du site", () => {
    const [t] = themesFort(bleu);
    expect(appliquerTheme({ ...bleu, texteSecondaire: "#555555" } as never, t).texteSecondaire).toBeUndefined();
  });
});

describe("sous-titres sur fond fort", () => {
  test("la pastille se détache du fond fort et son texte reste lisible", () => {
    for (const da of [bleu, { fond: "#f7f3ea", texte: "#1a1a2e", accent: "#d9480f" }, { fond: "#0b0b0f", texte: "#f5f5f5", accent: "#a3e635" }]) {
      for (const t of themesFort(da)) {
        const c = couleursSousTitres(appliquerTheme({ ...da, police: null, logo: null, logoFond: null } as never, t));
        expect(contraste(c.pastille, t.fond)).toBeGreaterThanOrEqual(2.5);
        expect(contraste(c.texte, c.pastille)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(c.accent, c.pastille)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("choix des scènes", () => {
  test("film de 6 scènes : accroche, une scène texte intermédiaire (points) et fin", () => {
    expect(scenesFortes(film6()).map((x) => (x ? 1 : 0))).toEqual([1, 0, 0, 0, 1, 1]);
  });
  test("film de 5 scènes ou moins : accroche et fin seulement", () => {
    const f = { ...(film6() as object), scenes: ["accroche", "site", "graphique", "points", "fin"].map((t) => sc(t)) } as never;
    expect(scenesFortes(f).map((x) => (x ? 1 : 0))).toEqual([1, 0, 0, 0, 1]);
  });
  test("l'intermédiaire évite les scènes fortes quand un autre choix existe, sinon se colle à l'une", () => {
    const g = { ...(film6() as object), scenes: ["accroche", "points", "site", "chiffre", "appareils", "fin"].map((t) => sc(t)) } as never;
    expect(scenesFortes(g).map((x) => (x ? 1 : 0))).toEqual([1, 0, 0, 1, 0, 1]);
    const f = { ...(film6() as object), scenes: ["accroche", "points", "site", "graphique", "appareils", "fin"].map((t) => sc(t)) } as never;
    expect(scenesFortes(f).map((x) => (x ? 1 : 0))).toEqual([1, 1, 0, 0, 0, 1]);
  });
  test("le chiffre passe avant les points, la plus proche du milieu gagne", () => {
    const f = { ...(film6() as object), scenes: ["accroche", "site", "points", "chiffre", "site", "appareils", "fin"].map((t) => sc(t)) } as never;
    expect(scenesFortes(f).map((x) => (x ? 1 : 0))).toEqual([1, 0, 0, 1, 0, 0, 1]);
  });
  test("champ de scène : « normal » retire, « fort » ajoute", () => {
    const f = { ...(film6() as object), scenes: ["accroche", "site", "graphique", "appareils", "points", "fin"].map((t) => sc(t, t === "accroche" ? { fond: "normal" } : t === "points" ? { fond: "normal" } : {})) } as never;
    expect(scenesFortes(f).map((x) => (x ? 1 : 0))).toEqual([0, 0, 0, 0, 0, 1]);
    const g = { ...(film6() as object), scenes: ["accroche", "site", "citation", "appareils", "points", "fin"].map((t) => sc(t, t === "citation" ? { fond: "fort" } : {})) } as never;
    expect(scenesFortes(g).map((x) => (x ? 1 : 0))).toEqual([1, 0, 1, 0, 0, 1]);
  });
  test("une scène de capture ne devient pas forte, même demandée", () => {
    const f = { ...(film6() as object), scenes: ["accroche", "site", "graphique", "appareils", "points", "fin"].map((t) => sc(t, t === "site" ? { fond: "fort" } : {})) } as never;
    expect(scenesFortes(f)[1]).toBe(false);
  });
  test("désactivé pour tout le film, ou en WebM transparent", () => {
    expect(scenesFortes(film6({ tempsForts: false })).every((x) => !x)).toBe(true);
    expect(scenesFortes(film6(), { transparent: true }).every((x) => !x)).toBe(true);
  });
  test("aucun thème lisible : tout reste normal, même si « fort » est demandé", () => {
    const f = { ...(film6() as object), da: { fond: "#808080", texte: "#7a7a7a", accent: "#7d7d7d", police: null, logo: null, logoFond: null } } as never;
    expect(scenesFortes(f).every((x) => !x)).toBe(true);
  });
  test("themeDeScene : l'intermédiaire prend le second thème s'il existe", () => {
    const f = film6();
    const th = themesFort(bleu);
    expect(themeDeScene(f, 0)).toEqual(th[0]);
    expect(themeDeScene(f, 4)).toEqual(th[1] ?? th[0]);
    expect(themeDeScene(f, 1)).toBeNull();
  });
});

describe("transitions entre fond clair et fond fort", () => {
  test("chaque côté d'un raccord peint le fond de l'autre scène : pas de flash à la coupe", () => {
    const [t] = themesFort(bleu);
    expect(fondsDeTransition("#ffffff", t.fond)).toEqual({ sortant: t.fond, entrant: "#ffffff" });
  });
  test("rideau : couleur visible sur les deux fonds voisins", () => {
    const [t] = themesFort(bleu);
    const c = couleurRideau(bleu, "#ffffff", t.fond);
    expect(contraste(c, t.fond)).toBeGreaterThanOrEqual(1.5);
    expect(contraste(c, "#ffffff")).toBeGreaterThanOrEqual(1.5);
    // entre deux fonds normaux, le rideau reste d'accent
    expect(couleurRideau(bleu, "#ffffff", "#ffffff")).toBe(bleu.accent);
  });
});
