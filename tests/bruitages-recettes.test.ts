// Bruitages synthétisés (retour du checker, point 7) : deux fabrications donnent le même fichier, octet pour octet.
// Sans graine, le bruit d'anoisesrc changeait à chaque fois : un worktree neuf (bruitages/*.wav hors git, refaits)
// rendait un son différent du dépôt principal, à code égal.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { convertir, RECETTES } from "../scripts/bruitages";

const empreinte = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

describe("recettes des bruitages", () => {
  for (const nom of Object.keys(RECETTES)) {
    test(`${nom} : fabrication reproductible`, () => {
      const d = mkdtempSync(join(tmpdir(), "ms-bruitage-"));
      convertir(RECETTES[nom], join(d, "a.wav"), d);
      convertir(RECETTES[nom], join(d, "b.wav"), d);
      expect(empreinte(join(d, "a.wav"))).toBe(empreinte(join(d, "b.wav")));
    });
  }
});
