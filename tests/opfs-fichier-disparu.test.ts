// Lot W9 : un fichier retiré pendant qu'on liste le projet (marque de travail effacée en fin de travail) ne fait plus
// échouer la liste. Avant : « A requested file or directory could not be found… » affiché à la place de la vraie erreur
// d'un travail qui venait d'échouer (essai en production, 15/12). OPFS simulé.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { stockageOpfs } from "../src/stockage/opfs";

const introuvable = () => Object.assign(new Error("introuvable"), { name: "NotFoundError" });
function fichier(taille: number, disparu = false) {
  return { kind: "file", getFile: async () => { if (disparu) throw introuvable(); return { size: taille, lastModified: 1 }; } };
}
function dossier(contenu: Record<string, unknown>): unknown {
  return {
    kind: "directory",
    async *entries() { for (const e of Object.entries(contenu)) yield e; },
    async getDirectoryHandle(nom: string) { const d = contenu[nom]; if (!d) throw introuvable(); return d; },
  };
}
const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
beforeAll(() => {
  const projet = dossier({ "projet.json": fichier(10), web: dossier({ "travail.json": fichier(5, true) }), "etude.json": fichier(20) });
  const racine = { getDirectoryHandle: async () => dossier({ film: projet }) };
  Object.defineProperty(globalThis, "navigator", { value: { storage: { getDirectory: async () => racine } }, configurable: true });
});
afterAll(() => { if (original) Object.defineProperty(globalThis, "navigator", original); else delete (globalThis as { navigator?: unknown }).navigator; });

describe("stockageOpfs.lister", () => {
  test("un fichier qui disparaît pendant la liste est ignoré, les autres sont listés", async () => {
    const liste = await stockageOpfs().lister("film");
    expect(liste.map((f) => f.chemin)).toEqual(["etude.json", "projet.json"]);
  });
});
