import { describe, expect, test } from "bun:test";
import { lireDuCadre, lireVersCadre, PAGE_CADRE, politiqueCadre, SCRIPT_CADRE } from "../src/libre/protocole-cadre";

describe("messages du cadre de scène libre (iframe du studio)", () => {
  test("seuls trois messages passent, réduits à leurs champs", () => {
    expect(lireDuCadre({ ms: "pret", jeton: "x" })).toEqual({ ms: "pret" });
    expect(lireDuCadre({ ms: "image-faite", image: 12, autre: 1 })).toEqual({ ms: "image-faite", image: 12 });
    expect(lireDuCadre({ ms: "erreur", erreur: "x".repeat(2000) })).toEqual({ ms: "erreur", erreur: "x".repeat(600) });
    for (const m of [null, "pret", [], { ms: "image-faite", image: "12" }, { ms: "erreur", erreur: 3 }, { ms: "appel", url: "/api/films" }, { ms: "naviguer" }]) {
      expect(lireDuCadre(m)).toBeNull();
    }
  });

  test("le cadre n'accepte que la scène et l'image", () => {
    expect(lireVersCadre({ ms: "image", image: 3 })).toEqual({ ms: "image", image: 3 });
    expect(lireVersCadre({ ms: "image", image: 1.5 })).toBeNull();
    expect(lireVersCadre({ ms: "scene", scene: { s: { type: "libre" }, modeleMedia: "/media/a/\u0000" } })?.ms).toBe("scene");
    expect(lireVersCadre({ ms: "scene", scene: { s: null } })).toBeNull();
  });
});

describe("page du cadre", () => {
  test("CSP : aucune connexion, script du cadre seulement, médias du studio, bac à sable même ouverte seule", () => {
    const p = politiqueCadre("http://localhost:4317");
    expect(p).toContain("default-src 'none'");
    expect(p).toContain("connect-src 'none'");
    expect(p).toContain(`script-src http://localhost:4317${SCRIPT_CADRE} 'unsafe-eval'`);
    expect(p).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(p).toContain("img-src http://localhost:4317/media/ data: blob:");
    expect(p).toContain("font-src data: blob:");
    expect(p).toMatch(/sandbox allow-scripts$/);
    expect(p).not.toContain("allow-same-origin");
  });

  test("la page ne porte que le script du cadre, sans script en ligne ni jeton", () => {
    expect(PAGE_CADRE).toContain(`<script src="${SCRIPT_CADRE}"></script>`);
    expect(PAGE_CADRE.match(/<script/g)).toHaveLength(1);
    expect(PAGE_CADRE).not.toContain("jeton");
  });
});
