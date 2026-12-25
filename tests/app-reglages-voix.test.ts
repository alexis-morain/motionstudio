// Réglages de l'app hors modèle d'IA (app/principal/reglages-voix.ts) : clé ElevenLabs, dossier des films. Sans Electron.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changerDossierFilms, etatFilms, lireCleElevenLabs, nombreDeFilms, testerElevenLabs } from "../app/principal/reglages-voix";
import { commandeMcp } from "../src/serveur/listes";

const repondre = (statut: number, corps: unknown = {}) => (async () => new Response(JSON.stringify(corps), { status: statut })) as unknown as typeof fetch;

describe("clé ElevenLabs", () => {
  test("une ligne sans espace, null pour retirer", () => {
    expect(lireCleElevenLabs("  sk_0123456789abcdef ")).toBe("sk_0123456789abcdef");
    expect(lireCleElevenLabs(null)).toBeNull();
    for (const x of ["", "court", "sk_0123456789 abcdef", "sk_0123456789\nabcdef"]) expect(() => lireCleElevenLabs(x)).toThrow("clé invalide");
  });
  test("test de la clé : nombre de voix, refus et panne en clair", async () => {
    expect(await testerElevenLabs("k", repondre(200, { voices: [{}, {}] }))).toEqual({ voix: 2 });
    await expect(testerElevenLabs("k", repondre(401))).rejects.toThrow("refuse cette clé");
    await expect(testerElevenLabs("k", repondre(500))).rejects.toThrow("erreur 500");
    await expect(testerElevenLabs("k", (async () => { throw new Error("réseau"); }) as unknown as typeof fetch)).rejects.toThrow("ne répond pas");
    await expect(testerElevenLabs(undefined)).rejects.toThrow("aucune clé");
  });
});

describe("dossier des films", () => {
  const poser = () => {
    const donnees = mkdtempSync(join(tmpdir(), "ms-donnees-")), cible = mkdtempSync(join(tmpdir(), "ms-films-"));
    for (const n of ["a", "b"]) { mkdirSync(join(donnees, "films", n), { recursive: true }); writeFileSync(join(donnees, "films", n, "projet.json"), n); }
    return { donnees, cible };
  };
  test("copie : les films arrivent, les originaux restent, un film du même nom n'est pas écrasé", async () => {
    const { donnees, cible } = poser();
    mkdirSync(join(cible, "a")); writeFileSync(join(cible, "a", "projet.json"), "déjà là");
    expect(await changerDossierFilms(donnees, cible, true)).toBe(cible);
    expect(readFileSync(join(cible, "a", "projet.json"), "utf8")).toBe("déjà là");
    expect(readFileSync(join(cible, "b", "projet.json"), "utf8")).toBe("b");
    expect(nombreDeFilms(join(donnees, "films"))).toBe(2);
    expect(etatFilms(donnees, cible)).toEqual({ dossier: cible, parDefaut: false, absent: null });
    await changerDossierFilms(donnees, null);
    expect(etatFilms(donnees, null)).toEqual({ dossier: join(donnees, "films"), parDefaut: true, absent: null });
    expect(existsSync(join(cible, "b"))).toBe(true);
  });
  test("refusé : dossier absent, relatif, ou emboîté avec l'actuel ; le réglage ne bouge pas", async () => {
    const { donnees } = poser();
    for (const x of ["/nulle/part", "relatif", join(donnees, "films", "a"), donnees]) await expect(changerDossierFilms(donnees, x)).rejects.toThrow();
    expect(etatFilms(donnees, null).parDefaut).toBe(true);
    expect(etatFilms(donnees, "/disque/debranche").absent).toBe("/disque/debranche");
  });
});

test("commande MCP prête à coller : chemins entre guillemets, sans installation pour le moteur regroupé", () => {
  expect(commandeMcp("/A B/mcp.js", "/A B/bun")).toBe('claude mcp add --scope user motionstudio -- "/A B/bun" --no-install "/A B/mcp.js"');
  expect(commandeMcp("/x/mcp.ts", "/bin/bun")).toBe('claude mcp add --scope user motionstudio -- "/bin/bun" "/x/mcp.ts"');
});
