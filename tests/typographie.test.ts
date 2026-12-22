import { describe, expect, test } from "bun:test";
import { decouperMots, insecables, insecablesScene } from "../src/film/typographie";

describe("typographie française à l'affichage", () => {
  test("l'espace avant ? ! : ; » et après « devient insécable (fine) : la ponctuation ne part plus seule à la ligne", () => {
    expect(insecables("Quel outil SaaS choisir ?")).toBe("Quel outil SaaS choisir ?");
    expect(insecables("« Un lieu habité » : voilà !")).toBe("« Un lieu habité » : voilà !");
    expect(insecables("Déjà insécable ?")).toBe("Déjà insécable ?");
  });
  test("rien d'autre ne change (adresses, heures, textes anglais)", () => {
    for (const t of ["https://saasradar.fr", "10:30", "Ready? Go!", "2 h 20 de Paris"]) expect(insecables(t)).toBe(t);
  });
  test("une scène : textes affichés traités, à toute profondeur ; fichiers, code, intention et voix intacts", () => {
    const s = { type: "libre", intention: "Pourquoi ?", fichier: "libres/a ?.tsx", voix: { texte: "Et vous ?" },
      props: { titre: "Et vous ?", cartes: [{ t: "Prêt ?" }], n: 3 } };
    expect(insecablesScene(s as never)).toEqual({ ...s, props: { titre: "Et vous ?", cartes: [{ t: "Prêt ?" }], n: 3 } } as never);
  });
});

test("le découpage en mots (animations mot à mot, tailles) ne coupe pas aux espaces insécables", () => {
  expect(decouperMots(insecables("Quel outil choisir ?"))).toEqual(["Quel", "outil", "choisir\u202f?"]);
  expect(decouperMots("  deux   mots ")).toEqual(["deux", "mots"]);
});

test("une adresse ne se coupe pas à son trait d'union (vu au premier usage : « link.morain.fr/rdv- » puis « site »)", () => {
  const WJ = "⁠"; // gluon sans chasse : aucun glyphe, aucune coupure
  expect(insecables("En parler : link.morain.fr/rdv-site")).toBe(`En parler : link.morain.fr/rdv-${WJ}site`);
  expect(insecables("https://2p-renovations.ch/nos-travaux")).toBe(`https://2p-${WJ}renovations.ch/nos-${WJ}travaux`);
  // Les mots composés ordinaires gardent leur coupure possible au trait d'union.
  for (const t of ["Peut-être demain", "No-code et low-code", "Saint-Étienne, 42"]) expect(insecables(t)).toBe(t);
});
