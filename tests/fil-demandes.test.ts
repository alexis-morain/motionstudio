// Fil des demandes d'un film (lot B4) : chaque demande laisse une trace avec son issue, et se reprend.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ErreurClaude } from "../src/claude/types";
import { annulerDerniere, lireFil, modifierScene } from "../src/storyboard/demande";
import { ajouterAuFil, FIL_MAX, filDepuis, marquerAnnulee, type DemandePassee } from "../src/storyboard/fil-demandes";

const da = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const accroche = { type: "accroche", duree: 3, lignes: ["Portes ouvertes."] };
const fin = { type: "fin", duree: 5, marque: "Atelier", phrase: "Du bois, sur mesure.", cta: "Visitez atelier.fr" };
function dossier() {
  const d = mkdtempSync(join(tmpdir(), "ms-fil-"));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ da, scenes: [accroche, fin] }));
  return d;
}
const repond = (ligne: string) => ({ appel: () => JSON.stringify({ ...accroche, lignes: [ligne] }), controle: async () => [] });
const une = (texte: string, x: Partial<DemandePassee> = {}): DemandePassee => ({ date: "2026-12-25T10:00:00.000Z", scene: 1, texte, etat: "faite", ...x });

describe("logique pure", () => {
  test("la plus récente d'abord, longueur bornée", () => {
    let fil: DemandePassee[] = [];
    for (let i = 0; i < FIL_MAX + 5; i++) fil = ajouterAuFil(fil, une(`d${i}`));
    expect(fil).toHaveLength(FIL_MAX);
    expect(fil[0].texte).toBe(`d${FIL_MAX + 4}`);
  });
  test("annuler ne marque que la demande de cette version", () => {
    const fil = marquerAnnulee([une("b", { version: "2.json" }), une("a", { version: "1.json" })], "2.json");
    expect(fil.map((x) => x.etat)).toEqual(["annulee", "faite"]);
  });
  test("fichier absent, abîmé ou étranger : fil vide ou entrées saines seulement", () => {
    expect(filDepuis(null)).toEqual([]);
    expect(filDepuis("{pas du json")).toEqual([]);
    expect(filDepuis('{"a":1}')).toEqual([]);
    expect(filDepuis(JSON.stringify([une("ok"), null, { texte: 3 }, une("x", { etat: "inconnu" as "faite" })]))).toEqual([une("ok")]);
  });
});

describe("sur un film", () => {
  test("une demande faite, puis annulée", async () => {
    const d = dossier();
    await modifierScene(d, 0, "plus direct", repond("Entrez."));
    expect(lireFil(d)).toMatchObject([{ scene: 1, texte: "plus direct", etat: "faite" }]);
    annulerDerniere(d);
    expect(lireFil(d)[0].etat).toBe("annulee");
  });
  test("une demande refusée garde sa raison et peut être reprise", async () => {
    const d = dossier();
    await expect(modifierScene(d, 0, "ajoute un chiffre", repond("40 chantiers."))).rejects.toThrow();
    expect(lireFil(d)).toMatchObject([{ texte: "ajoute un chiffre", etat: "refusee" }]);
    expect(lireFil(d)[0].raison).toContain("40");
    expect(lireFil(d)[0].version).toBeUndefined();
  });
  test("consigne seulement relevée par le pilotage MCP, demande globale : aucune trace", async () => {
    const d = dossier();
    for (const code of ["capture", "mcp"]) {
      await expect(modifierScene(d, 0, "plus direct", { appel: { branche: "mcp", appeler: async () => { throw new ErreurClaude("x", { definitive: true, code }); } } })).rejects.toThrow();
    }
    await expect(modifierScene(d, 0, "passe le film en 9:16", repond("Entrez."))).rejects.toThrow(/format/);
    expect(lireFil(d)).toEqual([]);
  });
  test("un fil illisible ne fait pas échouer la modification", async () => {
    const d = dossier();
    writeFileSync(join(d, "demandes.json"), "cassé");
    await modifierScene(d, 0, "plus direct", repond("Entrez."));
    expect(JSON.parse(readFileSync(join(d, "demandes.json"), "utf8"))).toHaveLength(1);
  });
});
