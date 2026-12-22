import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { annulerDerniere, demandeGlobale, modifierScene } from "../src/storyboard/demande";
import { BANNIS } from "../src/storyboard/controles";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const fin = { type: "fin", duree: 5, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };
const site = { type: "site", duree: 5, titre: "Un atelier à Tours", capture: "captures/desktop.png", defilement: 0.5, etiquettes: ["Sur mesure"],
  voix: { texte: "L'atelier travaille le chêne.", fichier: "voix/a.wav", duree: 2.1 } };

function dossier() {
  const d = mkdtempSync(join(tmpdir(), "ms-demande-"));
  mkdirSync(join(d, "captures"));
  writeFileSync(join(d, "captures", "desktop.png"), "x");
  writeFileSync(join(d, "etude.json"), JSON.stringify({ texteSource: "Atelier de menuiserie à Tours depuis 1998. 12 chantiers par an.", titre: "Atelier", description: "", url: "https://atelier.fr" }));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes: [site, fin] }));
  return d;
}
const lire = (d: string) => JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));

describe("modifier une scène en le demandant (lot 3.1)", () => {
  test("demande globale : renvoyée vers les réglages", () => {
    expect(demandeGlobale("passe le film en 9:16")).toContain("format");
    expect(demandeGlobale("change la voix off pour une voix de femme")).toContain("voix");
    expect(demandeGlobale("un titre plus court")).toBeNull();
  });

  test("la scène revient validée ; les fichiers restent ceux du film ; seule sa voix est à refaire si elle change", async () => {
    const d = dossier();
    const prompts: string[] = [];
    const r = await modifierScene(d, 0, "titre plus percutant, voix plus courte", {
      appel: (p) => { prompts.push(p); return JSON.stringify({ ...site, titre: "Le chêne, à Tours", capture: "ailleurs.png", voix: { texte: "Du chêne, à Tours." } }); },
      controle: async () => [],
    });
    expect(prompts[0]).toContain("titre plus percutant");
    expect(prompts[0]).toContain("Un atelier à Tours");
    for (const m of BANNIS) expect(prompts[0]).toContain(m);
    expect(r.scene).toMatchObject({ titre: "Le chêne, à Tours", capture: "captures/desktop.png", voix: { texte: "Du chêne, à Tours." } });
    expect(lire(d).scenes[0].voix.fichier).toBeUndefined();
  });

  test("la voix inchangée garde son fichier", async () => {
    const d = dossier();
    await modifierScene(d, 0, "titre plus court", { appel: () => JSON.stringify({ ...site, titre: "L'atelier" }), controle: async () => [] });
    expect(lire(d).scenes[0].voix).toMatchObject({ fichier: "voix/a.wav", duree: 2.1 });
  });

  test("chiffre inventé, schéma ou mise en page : refus renvoyé au modèle", async () => {
    const d = dossier();
    const prompts: string[] = [];
    const reponses = [
      JSON.stringify({ ...site, titre: "40 chantiers par an" }),
      JSON.stringify({ ...site, etiquettes: ["a", "b", "c", "d"] }),
      JSON.stringify({ ...site, titre: "Un titre beaucoup trop long pour la colonne" }),
      JSON.stringify({ ...site, titre: "12 chantiers par an" }),
    ];
    let n = 0;
    await expect(modifierScene(d, 0, "un chiffre", {
      appel: (p) => { prompts.push(p); return reponses[n++]; },
      controle: async (_d, f) => (f.scenes[0].type === "site" && f.scenes[0].titre.length > 30 ? ["scène 1 : le texte sort du cadre"] : []),
    })).rejects.toThrow(/3 essais/);
    expect(prompts[1]).toContain("40");
    expect(prompts[2]).toContain("etiquettes");
    const r = await modifierScene(d, 0, "un chiffre", { appel: () => reponses[3], controle: async () => [] });
    expect(r.scene).toMatchObject({ titre: "12 chantiers par an" });
  });

  test("historique : chaque modification garde la version d'avant ; annuler la remet", async () => {
    const d = dossier();
    await modifierScene(d, 0, "titre", { appel: () => JSON.stringify({ ...site, titre: "Premier" }), controle: async () => [] });
    await modifierScene(d, 0, "titre", { appel: () => JSON.stringify({ ...site, titre: "Second" }), controle: async () => [] });
    expect(readdirSync(join(d, "historique"))).toHaveLength(2);
    expect(annulerDerniere(d)).toContain("scène 1");
    expect(lire(d).scenes[0].titre).toBe("Premier");
    annulerDerniere(d);
    expect(lire(d).scenes[0].titre).toBe("Un atelier à Tours");
    expect(() => annulerDerniere(d)).toThrow(/rien à annuler/);
    expect(existsSync(join(d, "STORYBOARD.md"))).toBe(true);
  });

  test("une scène libre : la demande repart dans la boucle d'écriture, avec son code actuel", async () => {
    const d = dossier();
    mkdirSync(join(d, "libres"));
    writeFileSync(join(d, "libres", "01-x.tsx"), "export default () => null;\n");
    writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes: [{ type: "libre", duree: 5, intention: "Une barre de recherche", fichier: "libres/01-x.tsx", props: { t: "a" } }, fin] }));
    let vu: { demande: string; code: string } | undefined;
    const r = await modifierScene(d, 0, "la barre plus large", {
      controle: async () => [],
      ecrireLibre: async (_d, f, i, m) => { vu = m; return { film: { ...f, scenes: f.scenes.map((s, k) => (k === i ? { ...s, props: { t: "b" } } : s)) }, reussi: true, essais: 1 }; },
    });
    expect(vu).toEqual({ demande: "la barre plus large", code: "export default () => null;\n" });
    expect(r.scene).toMatchObject({ props: { t: "b" } });
  });
});
