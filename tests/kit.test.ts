import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clicsDuTrajet, couper, positionCurseur, tailleAjustee, texteFrappe, valeurCompteur } from "../src/libre/logique";
import { ICONES } from "../src/libre/icones";

describe("texte ajusté à sa boîte", () => {
  test("garde la taille maximale quand le texte tient", () => {
    expect(tailleAjustee("Court", { largeur: 1000, hauteur: 200, max: 80 })).toBe(80);
  });

  test("réduit la taille pour qu'un texte long tienne en largeur et en hauteur", () => {
    const t = tailleAjustee("Un texte nettement plus long qui ne peut pas tenir sur une seule ligne", { largeur: 600, hauteur: 200, max: 120 });
    expect(t).toBeLessThan(120);
    const lignes = couper("Un texte nettement plus long qui ne peut pas tenir sur une seule ligne", 600, t);
    expect(lignes.length * t * 1.1).toBeLessThanOrEqual(200);
  });

  test("un mot trop long pour la largeur fait baisser la taille", () => {
    expect(tailleAjustee("Anticonstitutionnellement", { largeur: 400, hauteur: 1000, max: 100 })).toBeLessThanOrEqual(400 / (0.6 * 25));
  });

  test("ne descend jamais sous le minimum", () => {
    expect(tailleAjustee("x ".repeat(400), { largeur: 200, hauteur: 50, max: 80, min: 18 })).toBe(18);
  });

  test("lignes imposées : une seule ligne", () => {
    const t = tailleAjustee("Deux mots", { largeur: 300, hauteur: 1000, max: 200, lignesMax: 1 });
    expect(couper("Deux mots", 300, t)).toHaveLength(1);
  });
});

describe("frappe au clavier", () => {
  test("rien avant le début, tout à la fin, lettre à lettre entre les deux", () => {
    expect(texteFrappe("Bonjour", 0.5, 1, 10)).toBe("");
    expect(texteFrappe("Bonjour", 1.3, 1, 10)).toBe("Bon");
    expect(texteFrappe("Bonjour", 5, 1, 10)).toBe("Bonjour");
  });
});

describe("trajet du curseur", () => {
  const trajet = [{ x: 0, y: 0, t: 0 }, { x: 100, y: 50, t: 1, clic: true }, { x: 100, y: 200, t: 2 }];

  test("aux étapes, le curseur est sur le point ; avant et après, il y reste", () => {
    expect(positionCurseur(trajet, -1)).toMatchObject({ x: 0, y: 0 });
    expect(positionCurseur(trajet, 1)).toMatchObject({ x: 100, y: 50 });
    expect(positionCurseur(trajet, 9)).toMatchObject({ x: 100, y: 200 });
  });

  test("entre deux étapes, il avance en douceur (plus lentement au départ et à l'arrivée)", () => {
    const debut = positionCurseur(trajet, 0.1).x;
    const milieu = positionCurseur(trajet, 0.5).x;
    expect(milieu).toBeGreaterThan(40);
    expect(milieu).toBeLessThan(60);
    expect(debut).toBeLessThan(10);
  });

  test("un clic presse le curseur juste après l'arrivée", () => {
    expect(positionCurseur(trajet, 1.08).presse).toBeGreaterThan(0.5);
    expect(positionCurseur(trajet, 0.5).presse).toBe(0);
  });

  test("les clics donnent les repères de bruitage (lot 2.5)", () => {
    expect(clicsDuTrajet(trajet)).toEqual([1]);
  });
});

describe("compteur", () => {
  test("compte jusqu'à la valeur en gardant préfixe, suffixe et format", () => {
    expect(valeurCompteur("1 200", 1)).toBe("1 200");
    expect(valeurCompteur("1 200", 0.5)).toBe("600");
    expect(valeurCompteur("98 %", 0.5)).toBe("49 %");
    expect(valeurCompteur("4,5/5", 1)).toBe("4,5/5");
    expect(valeurCompteur("4,5/5", 0)).toBe("0,0/5");
    expect(valeurCompteur("+30 %", 1)).toBe("+30 %");
  });

  test("un texte sans nombre reste tel quel", () => {
    expect(valeurCompteur("Gratuit", 0.3)).toBe("Gratuit");
  });
});

describe("documentation du kit", () => {
  test("chaque export de ms-kit figure dans KIT.md", async () => {
    const kit = await import("../src/libre/kit");
    const doc = readFileSync(join(import.meta.dir, "../src/libre/KIT.md"), "utf8");
    const absents = Object.keys(kit).filter((nom) => !new RegExp("`" + nom + "[`(]").test(doc));
    expect(absents).toEqual([]);
  });

  test("une vingtaine d'icônes, toutes nommées dans KIT.md", () => {
    const doc = readFileSync(join(import.meta.dir, "../src/libre/KIT.md"), "utf8");
    expect(ICONES.length).toBeGreaterThanOrEqual(20);
    expect(ICONES.filter((n) => !doc.includes(n))).toEqual([]);
  });
});

describe("kit et compilateur d'accord (suite du premier usage)", () => {
  test("chaque icône que KIT.md propose passe la vérification du code", async () => {
    const { verifier } = await import("../src/libre/compilateur");
    const doc = readFileSync(join(import.meta.dir, "../src/libre/KIT.md"), "utf8");
    const ligne = doc.slice(doc.indexOf("`ICONES` donne la liste des noms"));
    const proposees = ICONES.filter((n) => new RegExp(`[ :,]${n}[,.]`).test(ligne.slice(0, 600)));
    expect(proposees.length).toBeGreaterThanOrEqual(20);
    const refusees = proposees.filter((n) => verifier(`import { Icone } from "ms-kit";\nexport default function S() { return <Icone nom="${n}" />; }\n`).erreurs.length);
    expect(refusees).toEqual([]);
  });

  test("KIT.md dit que la zone sûre s'arrête au-dessus des sous-titres", () => {
    const doc = readFileSync(join(import.meta.dir, "../src/libre/KIT.md"), "utf8");
    expect(doc).toMatch(/`useZone\(\)`[\s\S]{0,200}au-dessus des sous-titres/);
  });

  test("l'exemple de KIT.md passe la vérification du code", async () => {
    const { verifier } = await import("../src/libre/compilateur");
    const doc = readFileSync(join(import.meta.dir, "../src/libre/KIT.md"), "utf8");
    const exemples = [...doc.matchAll(/```tsx\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(exemples.length).toBeGreaterThanOrEqual(2);
    for (const e of exemples) expect(verifier(e)).toEqual({ erreurs: [], texteEnDur: [] });
  });
});

// Premier usage, simplification réelle (pu-simplification) : `style={{ ...titre }}` posait 84 px au lieu de la taille
// calculée ; le titre débordait sa boîte et le lint refusait deux essais d'Opus.
describe("TexteAjuste garde sa taille calculée", () => {
  test("le style donné ne remplace ni la taille, ni l'interligne, ni la graisse", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { TexteAjuste, titre } = await import("../src/libre/kit");
    const texte = "Comparez les meilleurs logiciels.";
    const attendue = tailleAjustee(texte, { largeur: 914, hauteur: 150, max: 72, min: 30, lignesMax: 2, chasse: 0.6 });
    const html = renderToStaticMarkup(createElement(TexteAjuste, { texte, largeur: 914, hauteur: 150, max: 72, min: 30, lignesMax: 2, style: { ...titre, color: "#111" } }));
    expect(html).toContain(`font-size:${attendue}px`);
    expect(html).not.toContain("font-size:84px");
    expect(html).toContain("line-height:1.1");
    expect(html).toContain("font-weight:700");
    expect(html).toContain("color:#111");
  });
});
