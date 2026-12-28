import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

// 28/12 : « film --sans-site --article » plantait avant l'étude (readFileSync jamais importé). Le modèle est injoignable exprès.
test("« ms film --sans-site --article » garde le texte de l'article dans l'étude", () => {
  const d = mkdtempSync(join(tmpdir(), "ms-article-"));
  try {
    const article = join(d, "a.md"), film = join(d, "film");
    writeFileSync(article, `# Portes ouvertes\n\n${"La brasserie ouvre ses cuves au public samedi 13 mars. ".repeat(12)}`);
    const r = Bun.spawnSync(["bun", CLI, "film", "--sans-site", film, "--article", article, "--brief", "x"], {
      stdout: "pipe", stderr: "pipe", timeout: 30_000,
      env: { ...process.env, MS_CLAUDE: "fournisseur", MS_FOURNISSEUR: "compatible", MS_FOURNISSEUR_URL: "http://127.0.0.1:9/v1", MS_MODELE_STANDARD: "aucun", MS_CLE_COMPATIBLE: "x" },
    });
    expect(r.stderr.toString()).not.toContain("readFileSync");
    expect(readFileSync(join(film, "etude.json"), "utf8")).toContain("ouvre ses cuves au public");
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}, 40_000);
