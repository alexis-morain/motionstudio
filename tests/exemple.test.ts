// Suite du premier usage, défaut 2 : le moteur n'étudiait qu'un site par film ; la maquette 2p Rénovations a dû être
// posée à la main. `ms film <url> --exemple <url2>` étudie aussi une page exemple, rangée dans exemple/ ; le
// storyboard peut poser ses captures en nommant ce que porte cette page.
import { describe, expect, test } from "bun:test";
import { film } from "../src/film/schema";
import { nomsHorsCapture } from "../src/storyboard/controles";
import { promptStoryboard, etudePourPrompt } from "../src/prompts/storyboard";
import { assembler } from "../src/storyboard/generer";
import { ajouterExemple } from "../src/etude/exemple";
import type { Etude } from "../src/etude/etudier";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 4, marque: "Alexis Morain", phrase: "Un site à vous.", cta: "alexis.morain.fr" };
const SITE = "Création de site internet pour les artisans. Alexis Morain. alexis.morain.fr";
const EXEMPLE_TEXTE = "2p Rénovations, rénovation à Aigle. Devis gratuit. apercu.morain.fr";

function etude(url: string, titre: string, texte: string): Etude {
  return { url, date: "", langue: "fr", titre, description: "", h1: titre, h2: [], paragraphes: [texte], boutons: [], texteSource: texte,
    palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, policeSource: "repli", logo: null, logoFond: null,
    captures: { desktop: "captures/desktop.png", mobile: "captures/mobile.png" }, images: [], sections: [], citations: [] } as Etude;
}

describe("page exemple étudiée à part", () => {
  test("rangée sous exemple/ : captures préfixées, textes gardés, étude principale intacte", () => {
    const e = ajouterExemple(etude("https://alexis.morain.fr/creation-site-internet/", "Sites pour artisans", SITE),
      etude("https://apercu.morain.fr/2p", "2p Rénovations", EXEMPLE_TEXTE));
    expect(e.captures).toEqual({ desktop: "captures/desktop.png", mobile: "captures/mobile.png" });
    expect(e.exemple).toMatchObject({ url: "https://apercu.morain.fr/2p", titre: "2p Rénovations",
      captures: { desktop: "exemple/captures/desktop.png", mobile: "exemple/captures/mobile.png" } });
    expect(e.exemple!.texteSource).toContain("Aigle");
  });

  test("le storyboard pose les captures de l'exemple quand le modèle les désigne", () => {
    const e = ajouterExemple(etude("https://alexis.morain.fr", "A", SITE), etude("https://apercu.morain.fr/2p", "2p", EXEMPLE_TEXTE));
    const f = assembler(e, { scenes: [
      { type: "appareils", duree: 5, titre: "Maquette pour 2p Rénovations", desktop: "exemple/captures/desktop.png", mobile: "exemple/captures/mobile.png" },
      { type: "site", duree: 5, titre: "Création de site internet", capture: "captures/desktop.png", defilement: 0.4 },
      { type: "mobile", duree: 4, titre: "2p Rénovations sur téléphone", capture: "exemple/captures/mobile.png" },
      fin,
    ] });
    expect(f.scenes[0]).toMatchObject({ desktop: "exemple/captures/desktop.png", mobile: "exemple/captures/mobile.png" });
    expect(f.scenes[1]).toMatchObject({ capture: "captures/desktop.png" });
    expect(f.scenes[2]).toMatchObject({ capture: "exemple/captures/mobile.png" });
  });

  test("sans exemple étudié, une capture d'exemple demandée est refusée en clair", () => {
    expect(() => assembler(etude("https://a.fr", "A", SITE), { scenes: [
      { type: "site", duree: 5, titre: "X", capture: "exemple/captures/desktop.png", defilement: 0.4 }, fin] })).toThrow(/exemple/);
  });

  test("nomsHorsCapture : sur une capture de l'exemple, les noms viennent de l'exemple (et pas du site principal)", () => {
    const f = film.parse({ da: DA, scenes: [
      { type: "appareils", duree: 5, titre: "Maquette pour 2p Rénovations, à Aigle", desktop: "exemple/captures/desktop.png", mobile: "exemple/captures/mobile.png" },
      { type: "site", duree: 5, titre: "Maquette pour 2p Rénovations", capture: "captures/desktop.png", defilement: 0.4 },
      { type: "mobile", duree: 4, titre: "Le site de Dupont Toitures", capture: "exemple/captures/mobile.png" },
      fin,
    ] });
    const r = nomsHorsCapture(f, SITE, { texte: EXEMPLE_TEXTE, url: "https://apercu.morain.fr/2p" });
    expect(r.filter((x) => x.scene === 1)).toEqual([]);
    expect(r.filter((x) => x.scene === 2).map((x) => x.nom)).toContain("2p Rénovations");
    expect(r.find((x) => x.scene === 3)).toMatchObject({ nom: "Dupont Toitures", url: "https://apercu.morain.fr/2p" });
  });

  test("le prompt présente la page exemple, ses captures et ses textes", () => {
    const e = ajouterExemple(etude("https://alexis.morain.fr", "A", SITE), etude("https://apercu.morain.fr/2p", "2p Rénovations", EXEMPLE_TEXTE));
    const p = promptStoryboard({ etude: etudePourPrompt(e), brief: "", options: {} });
    expect(p).toContain("exemple/captures/desktop.png");
    expect(p).toContain("https://apercu.morain.fr/2p");
    expect(p).toContain("Devis gratuit");
  });
});
