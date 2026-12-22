// Rendu brut hors du dossier du film (lot 1.3, cinquième retour du checker) : en public, le film sans filigrane
// s'écrit dans un dossier temporaire à part ; film.mp4 n'apparaît qu'après incrustation et contrôle ; le brut part sur
// tout échec, à la fin et à l'arrêt du processus (Ctrl+C).
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { espaceBrut } from "../src/rendu/brut";

describe("espace du rendu brut", () => {
  test("hors du dossier du film ; livré seulement à la fin, par déplacement ; nettoyé ensuite", () => {
    const film = mkdtempSync(join(tmpdir(), "ms-film-"));
    const b = espaceBrut();
    expect(b.dossier.startsWith(film)).toBe(false);
    const brut = b.chemin("film.mp4");
    writeFileSync(brut, "brut");
    expect(existsSync(join(film, "film.mp4"))).toBe(false);
    b.livrer(brut, join(film, "film.mp4"));
    expect(readFileSync(join(film, "film.mp4"), "utf8")).toBe("brut");
    expect(existsSync(brut)).toBe(false);
    b.nettoyer();
    expect(existsSync(b.dossier)).toBe(false);
    expect(() => b.chemin("x")).toThrow(/nettoyé/);
  });

  test("échec : nettoyer retire le brut, rien n'est livré", () => {
    const b = espaceBrut();
    writeFileSync(b.chemin("film.mp4"), "brut");
    b.nettoyer();
    expect(existsSync(b.dossier)).toBe(false);
    b.nettoyer(); // deux fois : sans erreur
  });

  test("Ctrl+C pendant le rendu : le brut est supprimé à l'arrêt du processus", async () => {
    const script = join(mkdtempSync(join(tmpdir(), "ms-brut-essai-")), "essai.ts");
    writeFileSync(script, `import { espaceBrut } from ${JSON.stringify(join(import.meta.dir, "../src/rendu/brut"))};
const b = espaceBrut(); require("node:fs").writeFileSync(b.chemin("film.mp4"), "brut"); console.log(b.dossier); setInterval(() => {}, 1000);`);
    const p = Bun.spawn(["bun", script], { stdout: "pipe" });
    const lecteur = p.stdout.getReader();
    let dossier = "";
    while (!dossier.includes("\n")) { const { value, done } = await lecteur.read(); if (done) break; dossier += new TextDecoder().decode(value); }
    dossier = dossier.trim();
    expect(existsSync(join(dossier, "film.mp4"))).toBe(true);
    p.kill("SIGINT");
    expect(await p.exited).toBe(130);
    expect(existsSync(dossier)).toBe(false);
  }, 30_000);
});

// Point 3 du cinquième retour : réencodage du studio web borné dans le temps.
describe("délai du réencodage du filigrane (studio web)", () => {
  test("2 minutes au moins, 20 s de calcul par seconde de film au-delà", async () => {
    const { delaiReencodage } = await import("../ui/src/controle-filigrane");
    expect(delaiReencodage(1)).toBe(120_000);
    expect(delaiReencodage(30)).toBe(600_000);
  });
});
