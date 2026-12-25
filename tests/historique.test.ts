import { describe, expect, test } from "bun:test";
import { annuler, historiqueVide, noter, PAS_MAX, raccourci, retablir } from "../ui/src/historique";

describe("annuler et rétablir", () => {
  test("rien à annuler ni à rétablir au départ", () => {
    expect(annuler(historiqueVide<string>(), "a")).toBeNull();
    expect(retablir(historiqueVide<string>(), "a")).toBeNull();
  });
  test("aller et retour", () => {
    const h = noter(noter(historiqueVide<string>(), "a", 0), "b", 1000);
    const u = annuler(h, "c")!;
    expect(u.etat).toBe("b");
    const u2 = annuler(u.h, u.etat)!;
    expect(u2.etat).toBe("a");
    const r = retablir(u2.h, u2.etat)!;
    expect(r.etat).toBe("b");
    expect(retablir(r.h, r.etat)!.etat).toBe("c");
  });
  test("un geste continu ne fait qu'un pas", () => {
    let h = historiqueVide<number>();
    for (let i = 0; i < 10; i++) h = noter(h, i, i * 100);
    expect(h.passe).toEqual([0]);
    expect(noter(h, 10, 5000).passe).toEqual([0, 10]);
  });
  test("un changement après une annulation efface la suite et ouvre un pas, même tout de suite", () => {
    const u = annuler(noter(historiqueVide<string>(), "a", 0), "b")!;
    const h = noter(u.h, "a", 10);
    expect(h.futur).toEqual([]);
    expect(h.passe).toEqual(["a"]);
  });
  test("la mémoire est bornée", () => {
    let h = historiqueVide<number>();
    for (let i = 0; i < PAS_MAX + 20; i++) h = noter(h, i, i * 1000);
    expect(h.passe.length).toBe(PAS_MAX);
    expect(h.passe[0]).toBe(20);
  });
});

describe("raccourcis", () => {
  const e = (key: string, plus = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...plus });
  const corps = { tagName: "BODY" }, texte = { tagName: "INPUT", type: "text" };
  test("annuler, rétablir, enregistrer, lecture", () => {
    expect(raccourci(e("z", { metaKey: true }), corps)).toBe("annuler");
    expect(raccourci(e("Z", { metaKey: true, shiftKey: true }), corps)).toBe("retablir");
    expect(raccourci(e("y", { ctrlKey: true }), corps)).toBe("retablir");
    expect(raccourci(e("s", { metaKey: true }), texte)).toBe("enregistrer");
    expect(raccourci(e(" "), corps)).toBe("lecture");
    expect(raccourci(e("z"), corps)).toBeNull();
  });
  test("un champ de texte garde son annulation et ses espaces ; un bouton garde son espace", () => {
    expect(raccourci(e("z", { metaKey: true }), texte)).toBeNull();
    expect(raccourci(e(" "), { tagName: "TEXTAREA" })).toBeNull();
    expect(raccourci(e(" "), { tagName: "BUTTON" })).toBeNull();
    expect(raccourci(e("z", { metaKey: true }), { tagName: "INPUT", type: "range" })).toBe("annuler");
  });
});
