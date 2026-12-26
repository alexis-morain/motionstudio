// Storyboard en images (lot B1) : images montrées par les vignettes, film muet, ouverture de la planche.
import { describe, expect, test } from "bun:test";
import { film as schema, type Film } from "../src/film/schema";
import { imagesDeControle } from "../src/film/mise-en-page";
import { departScene, filmDesVignettes, formeVignette, ouvreLaPlanche, vignettes } from "../ui/src/storyboard-images";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5b2e", police: null, logo: null };
const f = (): Film => schema.parse({
  da: DA, musique: { chemin: "musique/m.mp3", credit: "x" }, sousTitres: true, voixOff: { moteur: "mac", voix: "Thomas" },
  scenes: [
    { type: "ouverture", duree: 2, nom: "Atelier" },
    { type: "accroche", duree: 3, lignes: ["Bonjour"], voix: { texte: "Bonjour", fichier: "voix/1.mp3", duree: 1, mots: [{ texte: "Bonjour", debut: 0, fin: 0.5 }] } },
    { type: "fin", duree: 3, marque: "Atelier", phrase: "p", cta: "c" },
  ],
});

describe("vignettes", () => {
  test("une image par scène, la même que celle du contrôle de mise en page", () => {
    expect(vignettes(f())).toEqual(imagesDeControle(f()));
    expect(vignettes(f())).toHaveLength(3);
  });
  test("le film des vignettes ne charge aucun son, et garde ses sous-titres", () => {
    const v = filmDesVignettes(f());
    expect(v.musique).toBeNull();
    expect(v.fluide).toBe(false);
    expect(v.scenes.some((s) => s.voix?.fichier)).toBe(false);
    expect(v.scenes[1].voix?.mots).toHaveLength(1);
    expect(v.scenes[1].voix?.duree).toBe(1);
  });
  test("aucun code de scène libre dans le film des vignettes : une vignette n'exécute rien", () => {
    const x = f();
    x.scenes.splice(1, 0, { type: "libre", duree: 3, intention: "un compteur", props: {}, fichier: "libres/a.tsx", code: "export default () => null" } as unknown as Film["scenes"][number]);
    expect(JSON.stringify(filmDesVignettes(x))).not.toContain("export default");
    expect((x.scenes[1] as { code?: string }).code).toContain("export default");
  });
  test("le film d'origine n'est pas modifié", () => {
    const x = f();
    filmDesVignettes(x);
    expect(x.scenes[1].voix?.fichier).toBe("voix/1.mp3");
  });
});

describe("place dans la timeline", () => {
  test("bloc large : image et texte ; bloc étroit : image seule, rognée à la largeur du bloc", () => {
    expect(formeVignette(240, 46, 16 / 9)).toEqual({ largeur: 82, texte: true });
    expect(formeVignette(100, 46, 16 / 9)).toEqual({ largeur: 80, texte: false });
    expect(formeVignette(100, 46, 9 / 16)).toEqual({ largeur: 26, texte: true });
  });
});

test("retour à l'aperçu : image posée de la scène choisie, après sa transition d'entrée", () => {
  const x = f();
  expect(departScene(x, 0)).toBe(15);
  expect(departScene(x, 1)).toBeGreaterThan(Math.round(2 * 30) - 30);
  expect(departScene(x, 9)).toBe(15);
});

test("la planche s'ouvre seule quand un storyboard vient d'être écrit, pas après un rendu ou une retouche", () => {
  expect(["préparation", "storyboard"].every(ouvreLaPlanche)).toBe(true);
  expect(["rendu", "modification", "voix off", "contrôle"].some(ouvreLaPlanche)).toBe(false);
});
