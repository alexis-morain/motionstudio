// Retour du checker : l'outil MCP proposer_storyboard n'avait pas d'équivalent de --garder-voix et ses erreurs ne
// partaient que sur stderr. La suite d'après la synthèse est partagée (voixEtDuree) et rend ses messages.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { film, type Film } from "../src/film/schema";
import { voixEtDuree } from "../src/voix/apres";
import { ErreurClaude } from "../src/claude/types";

const DA = { fond: "#ffffff", texte: "#111111", accent: "#ff5a1f", police: null, logo: null };
const mots = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");

function dossierLong() {
  const dossier = mkdtempSync(join(tmpdir(), "ms-apres-"));
  const f = film.parse({ da: DA, voixOff: { moteur: "mac", voix: "Thomas" }, scenes: [
    { type: "accroche", duree: 11.4, lignes: ["Une ligne."], voix: { texte: mots(30), fichier: "voix/0.wav", duree: 11.4 } },
    { type: "accroche", duree: 9.1, lignes: ["Une ligne."], voix: { texte: mots(24), fichier: "voix/1.wav", duree: 9.1 } },
    { type: "fin", duree: 3.6, marque: "M", phrase: "Une phrase.", cta: "m.fr", voix: { texte: mots(8), fichier: "voix/2.wav", duree: 3 } },
  ] });
  writeFileSync(join(dossier, "storyboard.json"), JSON.stringify(f));
  writeFileSync(join(dossier, "projet.json"), JSON.stringify({ modele: "lancement", duree: 15 }));
  return { dossier, f };
}
const synthese = async (d: string): Promise<Film> => {
  const g = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
  return film.parse({ ...g, scenes: g.scenes.map((s: Film["scenes"][number]) => ({ ...s, voix: { ...s.voix, duree: s.voix!.texte.split(" ").length / 2.63 } })) });
};

describe("voix et durée après le storyboard (ms voix, MCP)", () => {
  test("garderVoix : aucune voix retouchée, aucun appel ; l'écart à la durée visée est rendu", async () => {
    const { dossier } = dossierLong();
    const avant = readFileSync(join(dossier, "storyboard.json"), "utf8");
    const r = await voixEtDuree(dossier, { garderVoix: true, synthese, appel: () => { throw new Error("aucun appel attendu"); } });
    expect(readFileSync(join(dossier, "storyboard.json"), "utf8")).toBe(avant);
    expect(r.messages.join("\n")).toMatch(/plus long que la durée visée/);
  });

  test("une erreur de Claude (quota) est rendue dans les messages, pas seulement sur stderr", async () => {
    const { dossier } = dossierLong();
    const r = await voixEtDuree(dossier, { synthese, appel: () => { throw new ErreurClaude("quota de l'abonnement atteint", { definitive: true, code: "quota" }); } });
    expect(r.messages.join("\n")).toMatch(/voix non raccourcies : .*quota/);
  });
});
