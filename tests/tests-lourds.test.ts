// Répartition de la suite (scripts/tests.ts) : fichiers lourds chacun dans son processus, légers ensemble. Garde : un
// fichier de test qui lance lui-même Chrome, Vite, wrangler, workerd, un rendu ou un assemblage doit être dans LOURDS.
// Le contrôle du groupe léger par scripts/tests.ts (lancements notés à l'exécution) attrape aussi les lancements
// indirects, par le moteur.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { groupes, lancementsParFichier, lireSortie, LOURDS } from "../scripts/tests";
import { commandeDe, fichierDeLaPile, LANCEMENT_LOURD } from "./aides/lancements";

const DOSSIER = import.meta.dir;
const MARQUES = /chromium\.launch|webkit\.launch|_electron\.launch|servirStudioWeb\(|renderMedia\(|renderStill\(|avecAssemblage\(|rendreDansLaPage\(|rendreParLeWeb\(|\bwrangler\b|\bworkerd\b/;

describe("répartition de la suite", () => {
  test("tout fichier de test qui lance Chrome, Vite, wrangler, un rendu ou un assemblage est dans LOURDS", () => {
    const fichiers = readdirSync(DOSSIER).filter((f) => /\.test\.tsx?$/.test(f) && f !== basename(import.meta.path));
    const oublies = fichiers.filter((f) => MARQUES.test(readFileSync(join(DOSSIER, f), "utf8")) && !LOURDS.includes(f));
    expect(oublies).toEqual([]);
  });

  test("LOURDS ne nomme que des fichiers présents, sans doublon", () => {
    const fichiers = readdirSync(DOSSIER);
    expect(LOURDS.filter((f) => !fichiers.includes(f))).toEqual([]);
    expect(new Set(LOURDS).size).toBe(LOURDS.length);
  });

  test("groupes : un processus par lourd, puis les légers ensemble (ou chacun seul)", () => {
    const g = groupes(["a.test.ts", "lint.test.ts", "b.test.ts", "studio-web.test.ts"]);
    expect(g.map((x) => [x.nom, x.fichiers, x.leger])).toEqual([
      ["lint.test.ts", ["lint.test.ts"], false], ["studio-web.test.ts", ["studio-web.test.ts"], false], ["légers", ["a.test.ts", "b.test.ts"], true],
    ]);
    expect(groupes(["a.test.ts", "b.test.ts"], true).map((x) => x.nom)).toEqual(["a.test.ts", "b.test.ts"]);
  });

  test("lecture de la sortie de bun test : totaux, échecs rangés par fichier", () => {
    const sortie = ["bun test v1.3.13", "", "tests/a.test.ts:", "(pass) x", "", "tests/b.test.ts:", "error: boum", "(fail) b > casse [12.00ms]",
      "(fail) b > casse aussi", "", " 3 pass", " 2 skip", " 2 fail", " 9 expect() calls"].join("\n");
    expect(lireSortie(sortie)).toEqual({ pass: 3, fail: 2, skip: 2, echecs: [{ fichier: "b.test.ts", test: "b > casse" }, { fichier: "b.test.ts", test: "b > casse aussi" }] });
  });

  test("lancements notés : commande, fichier de la pile, un par fichier", () => {
    expect(commandeDe([["/x/node_modules/.bin/vite", "preview"]])).toBe("/x/node_modules/.bin/vite preview");
    expect(commandeDe([{ cmd: ["/y/esbuild", "--service=0.28.1"] }])).toBe("/y/esbuild --service=0.28.1");
    for (const c of ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --x", "/c/chrome-headless-shell", "/n/@esbuild/darwin-arm64/bin/esbuild --service", "/n/.bin/vite preview --port 1", "bunx wrangler dev", "/n/workerd serve"])
      expect(LANCEMENT_LOURD.test(c)).toBe(true);
    for (const c of ["ffmpeg -i a.mp4", "ffprobe -v error", "bun scripts/ms.ts film", "sh -c true", "/n/.bin/vitest"]) expect(LANCEMENT_LOURD.test(c)).toBe(false);
    expect(fichierDeLaPile("Error\n    at f (/r/src/x.ts:1:2)\n    at <anonymous> (/r/tests/lint.test.ts:30:5)")).toBe("lint.test.ts");
    expect(fichierDeLaPile("Error\n    at f (/r/src/x.ts:1:2)")).toBe("inconnu");
    expect([...lancementsParFichier("a.test.ts\tchrome 1\na.test.ts\tchrome 2\ninconnu\tvite\n")]).toEqual([["a.test.ts", "chrome 1"], ["inconnu", "vite"]]);
  });
});
