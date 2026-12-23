import { expect, test } from "bun:test";
import { departNouveau } from "../ui/src/depart-nouveau";

const q = (s: string) => new URLSearchParams(s);

test("avec étude possible : site par défaut, adresse conservée", () => {
  expect(departNouveau(undefined, true)).toEqual({ source: "site", url: "", brief: "" });
  expect(departNouveau(q("source=site&url=https://a.fr"), true)).toEqual({ source: "site", url: "https://a.fr", brief: "" });
});

test("sans service (studio web) : « Un brief » par défaut", () => {
  expect(departNouveau(undefined, false).source).toBe("brief");
});

test("sans service, une adresse saisie sur l'accueil passe dans le brief", () => {
  expect(departNouveau(q("source=site&url=https://saasradar.fr"), false)).toEqual({ source: "brief", url: "", brief: "Site : https://saasradar.fr" });
});

test("sans service, l'adresse précède un brief déjà saisi", () => {
  expect(departNouveau(q("source=site&url=https://a.fr&brief=Film%20court"), false).brief).toBe("Site : https://a.fr\n\nFilm court");
});

test("une marque reste une marque, un brief reste un brief", () => {
  expect(departNouveau(q("marque=acme"), false).source).toBe("marque");
  expect(departNouveau(q("source=brief&brief=idee"), false)).toEqual({ source: "brief", url: "", brief: "idee" });
});

// Galerie d'exemples (23/12) : « Créer un film comme celui-ci » pose modèle, format, durée, voix et brief guidé.
import { reglagesDepart } from "../ui/src/depart-nouveau";

test("réglages d'un exemple : format, durée, voix, brief guidé", () => {
  const r = reglagesDepart(q("modele=social&format=9:16&duree=15&voix=mac:Thomas&histoire=Une%20lectrice&fin=booklibre.app"));
  expect(r).toEqual({ format: "9:16", duree: "15", voix: "mac:Thomas", guide: { histoire: "Une lectrice", rythme: "", look: "", fin: "booklibre.app" } });
});

test("réglages inconnus ou hors liste : rien n'est posé", () => {
  expect(reglagesDepart(q("format=3:2&duree=25&voix=x"))).toEqual({ format: null, duree: null, voix: null, guide: null });
  expect(reglagesDepart(undefined)).toEqual({ format: null, duree: null, voix: null, guide: null });
  expect(reglagesDepart(q("duree=auto")).duree).toBe("auto");
});
