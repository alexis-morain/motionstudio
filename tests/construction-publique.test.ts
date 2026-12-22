// Construction d'une version publique : le mode public est fixé à la construction, sans aucune clé (le projet est libre :
// ni forfait, ni filigrane). Le garde (scripts/construire-public.ts) pose la constante, refuse les essais et sonde ce qui
// est construit. Bundles Bun ciblant Bun (quelques secondes), pas de binaire compilé ici.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { constantesPubliques, construireSonde, controlerConstruction, sonder } from "../scripts/construire-public";

describe("construction publique", () => {
  test("aucune clé exigée : les constantes publiques se posent sans rien", () => {
    expect(constantesPubliques()).toEqual(["--define", "__MS_APP_PUBLIQUE__=true", "--define", "__MS_ESSAIS__=false"]);
  });

  test("construite sans les constantes : la sonde dit « pas public », le contrôle échoue", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-public-"));
    const s = sonder(construireSonde(join(d, "sonde.js"), []));
    expect(s).toEqual({ public: false });
    expect(controlerConstruction(s)).toMatch(/pas une version publique/);
  }, 60_000);

  test("construite par le garde : publique, l'environnement ne la change pas", () => {
    const d = mkdtempSync(join(tmpdir(), "ms-public-"));
    const sortie = construireSonde(join(d, "sonde.js"), constantesPubliques());
    expect(controlerConstruction(sonder(sortie))).toBeNull();
    expect(sonder(sortie, { MS_APP_PUBLIQUE: "0", MS_FORFAIT_CLE_PUBLIQUE: "A".repeat(43) })).toEqual({ public: true });
  }, 60_000);
});

describe("construction publique du studio web (Vite)", () => {
  test("define du build : le drapeau d'essai seul hors version publique ; en public, la constante, sans clé", () => {
    const { defineDuBuild } = require("../scripts/constantes-publiques") as typeof import("../scripts/constantes-publiques");
    expect(defineDuBuild({})).toEqual({ __MS_ESSAIS__: "false" });
    expect(defineDuBuild({ MS_ESSAIS: "1" })).toEqual({ __MS_ESSAIS__: "true" });
    expect(defineDuBuild({ MS_VERSION_PUBLIQUE: "1" })).toEqual({ __MS_ESSAIS__: "false", __MS_APP_PUBLIQUE__: "true" });
    // Une ancienne variable de clé n'est plus lue.
    expect(defineDuBuild({ MS_VERSION_PUBLIQUE: "1", MS_FORFAIT_CLE_PRODUCTION: "pas-une-cle" })).toEqual({ __MS_ESSAIS__: "false", __MS_APP_PUBLIQUE__: "true" });
  });

  // Drapeau d'essai du lot W7 (faux Anthropic sur la boucle locale) : jamais dans une version publique.
  test("version publique avec MS_ESSAIS=1 : construction refusée (Vite, moteur compilé)", () => {
    const { defineDuBuild, sansEssais } = require("../scripts/constantes-publiques") as typeof import("../scripts/constantes-publiques");
    expect(() => defineDuBuild({ MS_VERSION_PUBLIQUE: "1", MS_ESSAIS: "1" })).toThrow(/construction publique refusée : MS_ESSAIS=1/);
    expect(() => sansEssais({ MS_ESSAIS: "1" })).toThrow(/construction publique refusée : MS_ESSAIS=1/);
    const { constantesPubliques, defineVite } = require("../scripts/construire-public") as typeof import("../scripts/construire-public");
    const avant = process.env.MS_ESSAIS;
    process.env.MS_ESSAIS = "1";
    try {
      expect(() => constantesPubliques()).toThrow(/construction publique refusée : MS_ESSAIS=1/);
      expect(() => defineVite()).toThrow(/construction publique refusée : MS_ESSAIS=1/);
    } finally { if (avant === undefined) delete process.env.MS_ESSAIS; else process.env.MS_ESSAIS = avant; }
    expect(constantesPubliques()).toContain("__MS_ESSAIS__=false");
    expect(defineVite().__MS_ESSAIS__).toBe("false");
  });

  test("un build public du studio web avec MS_ESSAIS=1 échoue dès la configuration de Vite", () => {
    const env = { ...process.env, MS_VERSION_PUBLIQUE: "1", MS_ESSAIS: "1" } as Record<string, string>;
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "../scripts/studio-web.ts"), "--construire-seulement"], { env, stdout: "pipe", stderr: "pipe" });
    expect(r.exitCode).not.toBe(0);
    expect(r.stderr.toString() + r.stdout.toString()).toMatch(/construction publique refusée : MS_ESSAIS=1/);
  }, 120_000);

  test("sonde d'un studio construit : constante restée, refusé", () => {
    const { controlerStudioConstruit } = require("../scripts/constantes-publiques") as typeof import("../scripts/constantes-publiques");
    const d = mkdtempSync(join(tmpdir(), "ms-dist-"));
    writeFileSync(join(d, "a.js"), "const p = typeof true;");
    expect(controlerStudioConstruit(d)).toBeNull();
    writeFileSync(join(d, "b.js"), "const p = typeof __MS_APP_PUBLIQUE__;");
    expect(controlerStudioConstruit(d)).toMatch(/b\.js construit sans la constante/);
    const e = mkdtempSync(join(tmpdir(), "ms-dist-"));
    writeFileSync(join(e, "a.js"), "const x = typeof __MS_ESSAIS__;");
    expect(controlerStudioConstruit(e)).toMatch(/a\.js construit sans le drapeau d'essai/);
  });
});
