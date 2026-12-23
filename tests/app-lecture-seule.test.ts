// L'app installée ne s'écrit jamais elle-même (régression du 13/12) : le moteur serveur (secours) écrivait le cache
// webpack de Remotion dans Resources/moteur/node_modules/.cache, ce qui cassait la signature (« a sealed resource is
// missing or invalid ») et échouerait sans droit d'écriture sur /Applications. Ici : copie de l'app signée, paquet mis en
// lecture seule, rendu serveur par son moteur, puis signature toujours valide. Lit MS_APP (un MotionStudio.app signé),
// par défaut /Applications/MotionStudio.app ; sauté sans app ou hors Mac.
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { trouverChrome } from "../src/installer";
import { filmCourt } from "./aides/film-court";

const SOURCE = process.env.MS_APP ?? "/Applications/MotionStudio.app";
const chrome = trouverChrome(join(import.meta.dir, ".."));
const pret = process.platform === "darwin" && existsSync(join(SOURCE, "Contents/Resources/moteur/scripts/ms.js")) && !!chrome;
const TMP = mkdtempSync(join(tmpdir(), "ms-app-lecture-seule-"));
const APP = join(TMP, "MotionStudio.app");
afterAll(() => {
  if (existsSync(APP)) Bun.spawnSync(["chmod", "-R", "u+w", APP]);
  rmSync(TMP, { recursive: true, force: true });
});

describe.skipIf(!pret)("app en lecture seule", () => {
  test("rendu serveur par le moteur de l'app, paquet en lecture seule : rendu réussi, signature intacte", () => {
    expect(Bun.spawnSync(["ditto", SOURCE, APP]).exitCode).toBe(0);
    expect(Bun.spawnSync(["codesign", "--verify", "--deep", "--strict", APP]).exitCode).toBe(0);
    expect(Bun.spawnSync(["chmod", "-R", "a-w", APP]).exitCode).toBe(0);
    const moteur = join(APP, "Contents/Resources/moteur");
    const donnees = join(TMP, "donnees");
    mkdirSync(join(donnees, "moteur"), { recursive: true });
    const film = filmCourt(join(donnees, "films", "court"));
    // Environnement de l'app (environnementApp) ; rendu serveur, celui qui assemble par webpack.
    const r = Bun.spawnSync([join(moteur, "bun"), "--no-install", join(moteur, "scripts/ms.js"), "rendre", film], {
      cwd: join(donnees, "moteur"), stdout: "pipe", stderr: "pipe",
      env: { PATH: process.env.PATH ?? "", HOME: TMP, MS_RACINE: moteur, MS_DONNEES: donnees, MS_BINAIRES: join(moteur, "binaires"),
        MS_TRAVAIL: join(donnees, "moteur"), MS_MOTEUR: join(moteur, "scripts/ms.js"), MS_CHROME: chrome!, MS_MOTEUR_RENDU: "serveur" },
    });
    const sortie = r.stdout.toString() + r.stderr.toString();
    const rendu = existsSync(join(film, "rendu.json")) ? JSON.parse(readFileSync(join(film, "rendu.json"), "utf8")) : null;
    expect(rendu?.problemes, sortie.slice(-1500)).toEqual([]);
    // Projet libre : jamais de filigrane (l'app 0.2.0 note encore `forfait: { filigrane: false }`, les suivantes plus rien).
    expect(rendu.forfait?.filigrane ?? false).toBe(false);
    // Rien d'écrit dans le paquet : pas de cache webpack, signature valide.
    expect(existsSync(join(moteur, "node_modules/.cache"))).toBe(false);
    const v = Bun.spawnSync(["codesign", "--verify", "--deep", "--strict", APP], { stderr: "pipe" });
    expect(v.exitCode, v.stderr.toString()).toBe(0);
  }, 300_000);
});
