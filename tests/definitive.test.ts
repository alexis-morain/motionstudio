// Une erreur définitive (quota, plafond, crédits, session, mode MCP) arrête chaque boucle d'essais au premier appel :
// réessayer ne changerait rien et coûterait des crédits. La scène libre est couverte dans libre.test.ts.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ErreurClaude, type Claude } from "../src/claude/types";
import { film } from "../src/film/schema";
import { genererStoryboard } from "../src/storyboard/generer";
import { modifierScene } from "../src/storyboard/demande";
import { doublerFilm, traduireFilm } from "../src/langue/doubler";
import { charteDuSujet } from "../src/etude/charte-sujet";
import { garderScene } from "../src/bibliotheque/bibliotheque";
import { etudeSansSite } from "../src/etude/etudier";
import { analyserReference } from "../src/reference/analyser";

// Claude qui refuse définitivement, et compte ses appels.
function claudeAuPlafond(definitive = true) {
  const appels: string[] = [];
  const c: Claude = {
    branche: "worker",
    async appeler(route) {
      appels.push(route);
      throw new ErreurClaude("Le service a atteint son plafond de dépense Claude du mois (20 $).", { definitive, code: definitive ? "plafond-organisation" : "anthropic" });
    },
  };
  return { c, appels };
}

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const FIN = { type: "fin", duree: 4, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };
const CODE = `import { Fond, MotsMontants, titre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  return <Fond dureeScene={duree}><MotsMontants texte={props.titre} debut={0.3} style={{ ...titre }} /></Fond>;
}
`;

function dossierSite(): string {
  const d = mkdtempSync(join(tmpdir(), "ms-definitive-"));
  writeFileSync(join(d, "etude.json"), JSON.stringify({ url: "https://atelier.fr", langue: "fr", titre: "Atelier", description: "", h1: "", h2: [], boutons: [],
    paragraphes: [], texteSource: "Atelier de menuiserie à Tours.", palette: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f" }, police: null, logo: null, captures: null }));
  const f = film.parse({ da, scenes: [{ type: "accroche", duree: 3, lignes: ["Un atelier à Tours."] },
    { type: "libre", duree: 5, intention: "Un tableau des chantiers de l'atelier", fichier: "libres/02-tableau.tsx", props: { titre: "Les chantiers" } }, FIN] });
  writeFileSync(join(d, "storyboard.json"), JSON.stringify(f));
  mkdirSync(join(d, "libres"));
  writeFileSync(join(d, "libres", "02-tableau.tsx"), CODE);
  return d;
}

describe("erreur définitive : un seul appel, l'erreur remonte telle quelle", () => {
  test("storyboard", async () => {
    const { c, appels } = claudeAuPlafond();
    await expect(genererStoryboard(dossierSite(), "", c, undefined, async () => [])).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["storyboard"]);
  });

  test("charte d'un projet sans site (et le storyboard qui l'attend)", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-definitive-charte-"));
    etudeSansSite(d, "Atelier Bois", "Portes ouvertes");
    const { c, appels } = claudeAuPlafond();
    await expect(charteDuSujet(d, c)).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["charte"]);
    writeFileSync(join(d, "projet.json"), JSON.stringify({ sansSite: true }));
    await expect(genererStoryboard(d, "", c, undefined, async () => [])).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["charte", "charte"]);
  });

  test("retouche d'une scène", async () => {
    const { c, appels } = claudeAuPlafond();
    await expect(modifierScene(dossierSite(), 0, "titre plus court", { appel: c, controle: async () => [] })).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["retouche"]);
  });

  test("doublage", async () => {
    const { c, appels } = claudeAuPlafond();
    const d = dossierSite();
    await expect(doublerFilm(d, join(mkdtempSync(join(tmpdir(), "ms-definitive-en-")), "en"), "en", c)).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["doublage"]);
  });

  test("bibliothèque", async () => {
    const { c, appels } = claudeAuPlafond();
    await expect(garderScene(dossierSite(), 2, { racine: mkdtempSync(join(tmpdir(), "ms-definitive-biblio-")), appel: c })).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["bibliotheque"]);
  });

  test("fiche de référence (un seul appel, sans boucle)", async () => {
    const { c, appels } = claudeAuPlafond();
    await expect(analyserReference([{ debut: 0, fin: 2, image: "/x.png" }], c)).rejects.toMatchObject({ code: "plafond-organisation" });
    expect(appels).toEqual(["fiche"]);
  });
});

describe("erreur passagère : les boucles réessaient comme avant", () => {
  test("storyboard et doublage : 3 essais", async () => {
    const s = claudeAuPlafond(false);
    await expect(genererStoryboard(dossierSite(), "", s.c, undefined, async () => [])).rejects.toThrow(/3 essais/);
    expect(s.appels).toHaveLength(3);
    const t = claudeAuPlafond(false);
    const f = film.parse({ da, scenes: [FIN] });
    await expect(traduireFilm(f, "fr", "en", t.c)).rejects.toThrow(/3 essais/);
    expect(t.appels).toHaveLength(3);
  });
});
