// App de bureau libre : le moteur LIVRÉ dans l'app (scripts/ms.js regroupé par app/construire.ts) est une version
// publique construite sans aucune clé, qui rend sans filigrane ni limite. Lit le moteur construit
// (app/construit/<plateforme>/moteur) ou MS_MOTEUR_APP (dossier Resources/moteur d'une app installée) ; sauté sinon.
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { controlerStudioConstruit } from "../scripts/constantes-publiques";
import { liensRelatifs } from "../app/empaquetage";
import { trouverChrome } from "../src/installer";
import { filmCourt } from "./aides/film-court";

const MOTEUR = process.env.MS_MOTEUR_APP ?? join(import.meta.dir, "../app/construit", `${process.platform}-${process.arch}`, "moteur");
const MS = join(MOTEUR, "scripts/ms.js");
const BUN = join(MOTEUR, process.platform === "win32" ? "bun.exe" : "bun");
const construit = existsSync(MS) && existsSync(BUN) && existsSync(join(MOTEUR, "app.json"));
if (!construit) console.log(`moteur de l'app non construit (${MOTEUR}) : tests du moteur livré sautés (cd app && bun construire.ts pour les jouer)`);
const MAISON = mkdtempSync(join(tmpdir(), "ms-libre-app-"));
afterAll(() => rmSync(MAISON, { recursive: true, force: true }));

describe.skipIf(!construit || process.platform !== "darwin")("moteur livré dans l'app : libre", () => {
  test("app.json : ni forfait ni clé de forfait", () => {
    const fiche = JSON.parse(readFileSync(join(MOTEUR, "app.json"), "utf8")) as Record<string, unknown>;
    expect(fiche.forfait).toBeUndefined();
    expect(fiche.cleForfait).toBeUndefined();
  });

  test("plus de commande « forfait » dans le moteur livré", () => {
    const r = Bun.spawnSync([BUN, "--no-install", MS, "aide"], { cwd: MAISON, stdout: "pipe", stderr: "pipe", env: { PATH: process.env.PATH ?? "", HOME: MAISON } });
    expect(r.stdout.toString() + r.stderr.toString()).not.toMatch(/forfait|filigrane/);
  });

  // Chaque page livrée porte la constante publique, sans constante restée ; le compositeur de Remotion n'a plus de
  // bibliothèque liée par chemin relatif.
  test("pages livrées publiques (interface et page de rendu), compositeur sans lien relatif", () => {
    for (const d of ["ui/dist", "ui/rendu/dist"]) expect(controlerStudioConstruit(join(MOTEUR, d))).toBeNull();
    const comp = join(MOTEUR, "node_modules/@remotion/compositor-darwin-arm64");
    for (const f of ["ffmpeg", "ffprobe", "remotion", "libavformat.dylib"]) {
      expect(liensRelatifs(Bun.spawnSync(["otool", "-L", join(comp, f)]).stdout.toString())).toEqual([]);
    }
  });

  // Un vrai rendu par le moteur livré (moteur serveur, celui du secours ; la fenêtre de l'app est couverte par le
  // parcours) : sans compte, sans jeton, en 1080p, sans filigrane.
  const chrome = trouverChrome(join(import.meta.dir, ".."));
  test.skipIf(!chrome)("un film rendu par le moteur livré, sans compte, est sans filigrane et reste en 1080p", () => {
    const dossier = filmCourt(join(MAISON, "films", "court"));
    const r = Bun.spawnSync([BUN, "--no-install", MS, "rendre", dossier, "--qualite", "1080p"], {
      cwd: MAISON, stdout: "pipe", stderr: "pipe",
      env: { PATH: process.env.PATH ?? "", HOME: MAISON, MS_RACINE: MOTEUR, MS_BINAIRES: join(MOTEUR, "binaires"), MS_TRAVAIL: MAISON, MS_CHROME: chrome! },
    });
    const sortie = r.stdout.toString() + r.stderr.toString();
    const rendu = JSON.parse(readFileSync(join(dossier, "rendu.json"), "utf8"));
    expect(rendu.problemes, sortie.slice(-1500)).toEqual([]);
    // Jamais de filigrane (MS_MOTEUR_APP peut viser l'app 0.2.0, qui note encore `forfait: { filigrane: false }`).
    expect(rendu.forfait?.filigrane ?? false).toBe(false);
    expect(rendu.qualite).toBe("1080p");
  }, 300_000);
});
