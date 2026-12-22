// `ms voix` ne réécrit storyboard.json et STORYBOARD.md que si leur contenu change.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ecrireSiChange } from "../src/fichiers";
import { voixDuFilm } from "../src/voix/voix";

const ancien = new Date("2020-01-01T00:00:00Z");
const film = {
  da: { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null },
  scenes: [
    { type: "accroche", duree: 3, lignes: ["Une accroche courte."] },
    { type: "fin", duree: 4.6, marque: "Exemple", phrase: "Une phrase courte.", cta: "exemple.fr" },
  ],
};

describe("écriture seulement si le contenu change", () => {
  test("ecrireSiChange : rien d'écrit pour un contenu identique, écrit sinon", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-ecrire-"));
    const f = join(d, "a.txt");
    expect(ecrireSiChange(f, "un")).toBe(true);
    utimesSync(f, ancien, ancien);
    expect(ecrireSiChange(f, "un")).toBe(false);
    expect(statSync(f).mtime.getTime()).toBe(ancien.getTime());
    expect(ecrireSiChange(f, "deux")).toBe(true);
    expect(readFileSync(f, "utf8")).toBe("deux");
  });

  test("ms voix sur un film sans voix à synthétiser : le second passage ne touche à rien", async () => {
    const d = mkdtempSync(join(tmpdir(), "ms-voix-"));
    writeFileSync(join(d, "storyboard.json"), JSON.stringify(film));
    await voixDuFilm(d);
    for (const n of ["storyboard.json", "STORYBOARD.md"]) utimesSync(join(d, n), ancien, ancien);
    await voixDuFilm(d);
    for (const n of ["storyboard.json", "STORYBOARD.md"]) expect(statSync(join(d, n)).mtime.getTime()).toBe(ancien.getTime());
  });
});
