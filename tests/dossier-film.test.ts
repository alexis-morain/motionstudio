// Outils MCP (lot 0.4) : le dossier d'un film est toujours un dossier sous films/ du projet, jamais un autre chemin.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dossierDuFilm } from "../src/dossier-film";

const films = mkdtempSync(join(tmpdir(), "ms-films-"));
mkdirSync(join(films, "demo"));

describe("dossier d'un film pour les outils MCP", () => {
  test("nom simple ou chemin absolu sous films/ : accepté", () => {
    expect(dossierDuFilm("demo", films)).toBe(join(films, "demo"));
    expect(dossierDuFilm("nouveau-film", films)).toBe(join(films, "nouveau-film"));
    expect(dossierDuFilm(join(films, "demo"), films)).toBe(join(films, "demo"));
    expect(dossierDuFilm(join(films, "lot", "film-1"), films)).toBe(join(films, "lot", "film-1"));
  });

  test("tout autre chemin : refus clair", () => {
    for (const d of ["/etc", "/Users/quelquun/Documents", join(films, ".."), "../secrets", "demo/../../x", films, "", join(tmpdir(), "ailleurs")]) {
      expect(() => dossierDuFilm(d, films), d).toThrow(/hors de films\//);
    }
  });

  test("un lien symbolique sous films/ qui sort de films/ : refusé", () => {
    symlinkSync(tmpdir(), join(films, "lien"));
    expect(() => dossierDuFilm("lien", films)).toThrow(/hors de films\//);
    expect(() => dossierDuFilm(join(films, "lien", "x"), films)).toThrow(/hors de films\//);
  });
});

describe("serveur MCP réel (stdio)", () => {
  test("un outil appelé sur un dossier hors de films/ répond une erreur claire, sans rien lire", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
    const transport = new StdioClientTransport({ command: "bun", args: [join(import.meta.dir, "../scripts/mcp.ts")], stderr: "ignore" });
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);
    try {
      for (const dossier of ["/etc", "../../..", join(import.meta.dir, "..")]) {
        const r = (await client.callTool({ name: "lire_storyboard", arguments: { dossier } })) as { isError?: boolean; content: { text: string }[] };
        expect(r.isError, dossier).toBe(true);
        expect(r.content[0].text).toMatch(/hors de films\//);
      }
    } finally {
      await client.close();
    }
  }, 30_000);
});
