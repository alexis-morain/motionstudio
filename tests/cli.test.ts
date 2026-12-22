import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CLI = join(import.meta.dir, "../scripts/ms.ts");
const commandes = [...readFileSync(CLI, "utf8").matchAll(/^\s*case "([a-z-]+)":/gm)].map((m) => m[1]).filter((c) => !c.startsWith("--"));

// Premier usage (8/12) : sans commande, la CLI n'en citait que 6 sur 23 (ni marque, ni libre, ni lint…).
for (const appel of [[], ["aide"], ["--help"]]) {
  test(`« ms ${appel.join(" ") || "(rien)"} » montre l'usage de toutes les commandes`, () => {
    const r = Bun.spawnSync(["bun", CLI, ...appel], { stdout: "pipe", stderr: "pipe" });
    const texte = r.stdout.toString() + r.stderr.toString();
    expect(commandes.length).toBeGreaterThan(20);
    for (const c of commandes) expect(texte).toContain(`ms.ts ${c}`);
    expect(r.exitCode).toBe(appel.length ? 0 : 2);
  });
}
