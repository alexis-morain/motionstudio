// Guide du premier film (prise en main, 23/12) : logique pure. Étapes ancrées sur l'interface réelle, avance seule
// quand l'utilisateur fait l'action, jamais en arrière par le contexte, état gardé et relu tel quel.
import { describe, expect, test } from "bun:test";
import { ETAPES, avancerSelonContexte, demarrer, ecartDuree, etapeSuivante, etapePrecedente, fermer, lireEtat, routeDeReprise, surSonEcran, type ContexteVisite } from "../ui/src/visite-etapes";

const nouveau: ContexteVisite = { page: "nouveau" };
const film = (x: Partial<NonNullable<ContexteVisite["film"]>> = {}): ContexteVisite => ({
  page: "mon-film", film: { nom: "mon-film", storyboard: false, travail: null, etat: "etude", onglet: "scene", sansSite: false, ...x },
});

describe("guide du premier film", () => {
  test("les étapes suivent le chemin réel, de Nouveau film au téléchargement", () => {
    expect(ETAPES.map((e) => e.id)).toEqual(["depart", "modele", "duree", "creer", "preparation", "scenes", "demande", "exporter", "rendre", "telecharger"]);
    expect(ETAPES.every((e) => e.ancre.length > 0)).toBe(true);
  });

  test("démarrer pose la première étape, fermer la termine pour de bon", () => {
    const e = demarrer();
    expect(e).toEqual({ etape: "depart", fini: false });
    expect(fermer(e)).toEqual({ etape: "depart", fini: true });
  });

  test("état relu : absent, illisible ou inconnu donne null ; un état valide revient tel quel", () => {
    expect(lireEtat(null)).toBeNull();
    expect(lireEtat("{pas du json")).toBeNull();
    expect(lireEtat(JSON.stringify({ etape: "nimporte", fini: false }))).toBeNull();
    expect(lireEtat(JSON.stringify({ etape: "scenes", fini: false, film: "mon-film" }))).toEqual({ etape: "scenes", fini: false, film: "mon-film" });
  });

  test("Suivant et Précédent restent dans les bornes", () => {
    expect(etapeSuivante({ etape: "depart", fini: false }).etape).toBe("modele");
    expect(etapePrecedente({ etape: "depart", fini: false }).etape).toBe("depart");
    expect(etapeSuivante({ etape: "telecharger", fini: false })).toEqual({ etape: "telecharger", fini: true });
  });

  test("le projet créé fait passer à la préparation et retient le film", () => {
    const e = avancerSelonContexte({ etape: "creer", fini: false }, film());
    expect(e).toEqual({ etape: "preparation", fini: false, film: "mon-film" });
    // Même sans avoir cliqué Suivant sur les étapes du formulaire.
    expect(avancerSelonContexte({ etape: "depart", fini: false }, film({ travail: "préparation" })).etape).toBe("preparation");
  });

  test("storyboard prêt : les scènes ; onglet Export : rendre ; film rendu : télécharger", () => {
    const base = { etape: "preparation" as const, fini: false, film: "mon-film" };
    expect(avancerSelonContexte(base, film({ storyboard: true })).etape).toBe("scenes");
    expect(avancerSelonContexte({ ...base, etape: "exporter" }, film({ storyboard: true, onglet: "export" })).etape).toBe("rendre");
    expect(avancerSelonContexte({ ...base, etape: "rendre" }, film({ storyboard: true, onglet: "export", travail: "rendu" })).etape).toBe("rendre");
    expect(avancerSelonContexte({ ...base, etape: "rendre" }, film({ storyboard: true, onglet: "export", etat: "film" })).etape).toBe("telecharger");
  });

  test("le contexte ne fait jamais reculer, et un autre film ne fait pas avancer", () => {
    const e = { etape: "demande" as const, fini: false, film: "mon-film" };
    expect(avancerSelonContexte(e, film({ storyboard: false }))).toEqual(e);
    expect(avancerSelonContexte(e, { ...film({ storyboard: true, onglet: "export" }), page: "autre", film: { nom: "autre", storyboard: true, travail: null, etat: "film", onglet: "export", sansSite: false } })).toEqual(e);
    expect(avancerSelonContexte({ etape: "depart", fini: true }, film({ storyboard: true }))).toEqual({ etape: "depart", fini: true });
  });

  test("sur son écran : formulaire dans Nouveau film, le reste dans l'éditeur du film suivi", () => {
    expect(surSonEcran({ etape: "modele", fini: false }, nouveau)).toBe(true);
    expect(surSonEcran({ etape: "modele", fini: false }, { page: "" })).toBe(false);
    expect(surSonEcran({ etape: "scenes", fini: false, film: "mon-film" }, film({ storyboard: true }))).toBe(true);
    expect(surSonEcran({ etape: "scenes", fini: false, film: "mon-film" }, { page: "films" })).toBe(false);
    expect(surSonEcran({ etape: "scenes", fini: false, film: "autre" }, film({ storyboard: true }))).toBe(false);
  });

  test("reprendre ramène là où l'étape se joue", () => {
    expect(routeDeReprise({ etape: "duree", fini: false })).toBe("#/nouveau");
    expect(routeDeReprise({ etape: "rendre", fini: false, film: "mon-film" })).toBe("#/mon-film");
    // Film perdu (supprimé, autre navigateur) : on repart de Nouveau film.
    expect(routeDeReprise({ etape: "rendre", fini: false })).toBe("#/nouveau");
  });
});

describe("durée obtenue face à la durée demandée", () => {
  test("rien à dire à 10 % près, ni en automatique", () => {
    expect(ecartDuree(30, 32.5, false)).toBeNull();
    expect(ecartDuree("auto", 40, false)).toBeNull();
    expect(ecartDuree(undefined, 40, false)).toBeNull();
  });
  test("plus long : la lecture, ou la voix off qui impose sa durée", () => {
    expect(ecartDuree(20, 24.9, false)).toEqual({ sens: "plus", demandee: 20, raison: "lecture" });
    expect(ecartDuree(20, 26, true)).toEqual({ sens: "plus", demandee: 20, raison: "voix" });
  });
  test("plus court : scènes raccourcies à la main ou voix plus courte", () => {
    expect(ecartDuree(60, 40, true)).toEqual({ sens: "moins", demandee: 60, raison: "voix" });
    expect(ecartDuree(60, 40, false)).toEqual({ sens: "moins", demandee: 60, raison: "scenes" });
  });
});
