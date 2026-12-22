// Dossier temporaire des séries de tests (lot garde-remotion) : à elle seule, supprimé à la fin.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

describe("dossier temporaire des tests", () => {
  test("la série écrit dans un dossier à elle", () => {
    expect(basename(tmpdir())).toStartWith("ms-tests-");
    expect(process.env.TMPDIR).toBe(tmpdir());
  });

  test("supprimé à la fin d'une série, avec ce qu'elle y a laissé", () => {
    const ici = mkdtempSync(join(tmpdir(), "ms-temp-essai-"));
    const fichier = join(ici, "essai.test.ts");
    writeFileSync(fichier, `import { test } from "bun:test";\nimport { mkdtempSync, writeFileSync } from "node:fs";\nimport { tmpdir } from "node:os";\nimport { join } from "node:path";\ntest("laisse un dossier", () => { const d = mkdtempSync(join(tmpdir(), "ms-laisse-")); writeFileSync(join(d, "x"), "x"); console.log("LAISSE " + d); });\n`);
    // Série fille, depuis la racine du dépôt (bunfig.toml), avec le TMPDIR d'origine.
    const r = Bun.spawnSync(["bun", "test", fichier], { cwd: join(import.meta.dir, ".."), env: { ...process.env, TMPDIR: dirname(tmpdir()) }, stdout: "pipe", stderr: "pipe" });
    const sortie = r.stdout.toString() + r.stderr.toString();
    const laisse = /LAISSE (\S+)/.exec(sortie)?.[1];
    expect(laisse).toBeDefined();
    expect(basename(dirname(laisse!))).toStartWith("ms-tests-");
    expect(existsSync(laisse!)).toBe(false);
    expect(existsSync(dirname(laisse!))).toBe(false);
  });
});
