// Critère du lot 0.1 : sur un film simulé, chaque appel à Claude (charte, storyboard, scène libre, relecture, retouche,
// bibliothèque, fiche de référence, doublage) passe par l'interface et écrit route, modèle, jetons et coût dans
// couts.json. Branche « clé personnelle » avec l'API Messages simulée : prompts, images jointes et prix réels.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeCle } from "../src/claude/cle";
import { coutDe } from "../src/claude/prix";
import { lireCouts } from "../src/couts";
import { etudeSansSite } from "../src/etude/etudier";
import { genererStoryboard } from "../src/storyboard/generer";
import { modifierScene } from "../src/storyboard/demande";
import { ecrireSceneLibre } from "../src/libre/generer";
import { outilsReels } from "../src/libre/outils";
import { garderScene } from "../src/bibliotheque/bibliotheque";
import { analyserReference } from "../src/reference/analyser";
import { doublerFilm } from "../src/langue/doubler";
import type { Film } from "../src/film/schema";

const CHARTE = { fond: "#f4efe6", texte: "#22201c", accent: "#b5532a", surface: "#ffffff", bordure: "#e2d9ca", rayon: { carte: 10, bouton: 999 },
  ombre: "douce", palette: ["#b5532a", "#3d5a40", "#22201c"], police: "Figtree", ton: "Chaleureux et artisanal, phrases courtes" };
const FIN = { type: "fin", duree: 4, marque: "Atelier Bois", phrase: "Le bois, fait main.", cta: "Passez à l’atelier" };
const LIBRE = { type: "libre", duree: 5, intention: "Un tableau kanban des chantiers de l'atelier, une carte passe en Fait",
  repli: { type: "accroche", duree: 3, lignes: ["Chaque chantier suivi."] } };
const CODE = `Voici la scène.
\`\`\`json
{ "titre": "Chaque chantier à sa place", "colonnes": ["À faire", "Fait"] }
\`\`\`
\`\`\`tsx
import { Fond, MotsMontants, useZone, titre } from "ms-kit";
export default function Scene({ duree, props }: { duree: number; props: { titre: string } }) {
  const z = useZone();
  return <Fond dureeScene={duree}><div style={{ position: "absolute", left: z.left, top: z.top }}><MotsMontants texte={props.titre} debut={0.3} style={{ ...titre }} /></div></Fond>;
}
\`\`\``;
const META = { resume: "Un tableau en colonnes où une carte passe d'une colonne à l'autre", emplacements: [
  { chemin: "titre", type: "texte", max: 40 }, { chemin: "colonnes", type: "liste", min: 2, max: 4 }], duree: [4, 7], formats: ["16:9"] };
const FICHE = { accroche: "Un plan serré sur l'établi", plans: [{ debut: 0, fin: 2, description: "L'établi" }], rythme: "lent", reste: ["l'ordre"], remplace: ["la marque"] };

// Réponse simulée selon la route, reconnue au début du prompt ; le doublage recopie les textes (mêmes longueurs, mêmes nombres).
function repondre(prompt: string): string {
  if (prompt.startsWith("Tu choisis la charte")) return JSON.stringify(CHARTE);
  if (prompt.startsWith("Tu écris le storyboard")) return JSON.stringify({ scenes: [{ type: "accroche", duree: 3, lignes: ["Portes ouvertes à l’atelier."] }, LIBRE, FIN] });
  if (prompt.startsWith("Tu écris UNE scène")) return CODE;
  if (prompt.startsWith("Tu relis une scène")) return '{"ok": true}';
  if (prompt.startsWith("Tu modifies UNE scène")) return JSON.stringify({ type: "accroche", duree: 3, lignes: ["Portes ouvertes."] });
  if (prompt.startsWith("Une scène de film en TSX")) return JSON.stringify(META);
  if (prompt.startsWith("Tu analyses une vidéo")) return JSON.stringify(FICHE);
  if (prompt.startsWith("Tu traduis")) {
    const lignes = prompt.split("Textes à traduire (scène par scène) :\n")[1].trim().split("\n").filter((l) => l.startsWith("{"));
    return JSON.stringify({ scenes: lignes.map((l) => ({ textes: Object.fromEntries(Object.entries(JSON.parse(l).textes as Record<string, { texte: string }>).map(([k, v]) => [k, v.texte])) })) });
  }
  throw new Error(`prompt inattendu : ${prompt.slice(0, 80)}`);
}

const USAGE = { input_tokens: 4000, output_tokens: 800, cache_read_input_tokens: 1200, cache_creation_input_tokens: 300 };
const fauxAnthropic = (async (_url: string, init: RequestInit) => {
  const corps = JSON.parse(String(init.body));
  const texte = corps.messages[0].content.at(-1).text as string;
  return new Response(JSON.stringify({ model: corps.model, content: [{ type: "text", text: repondre(texte) }], stop_reason: "end_turn", usage: USAGE }));
}) as unknown as typeof fetch;

describe("couts.json complet sur un film simulé (lot 0.1)", () => {
  test("chaque route note modèle, jetons et coût au prix API", async () => {
    const claude = claudeCle({ cle: "sk-test", fetch: fauxAnthropic });
    const dossier = mkdtempSync(join(tmpdir(), "ms-couts-film-"));
    etudeSansSite(dossier, "Atelier Bois", "Portes ouvertes");
    writeFileSync(join(dossier, "projet.json"), JSON.stringify({ sansSite: true, brief: "Portes ouvertes" }));
    const image = join(dossier, "apercu.png");
    writeFileSync(image, Buffer.from([137, 80, 78, 71]));

    // Charte du sujet, storyboard, scène libre écrite puis relue (aperçu simulé : pas de rendu).
    const outils = { ...outilsReels(claude), apercu: async () => ({ images: [{ format: "16:9" as const, part: 0.6, chemin: image }], defauts: [], erreurs: [] }) };
    const ecrireLibres = async (d: string, f: Film) => {
      const i = f.scenes.findIndex((s) => s.type === "libre");
      return (await ecrireSceneLibre(d, f, i, { outils, journal: () => {} })).film;
    };
    await genererStoryboard(dossier, "", claude, undefined, async () => [], ecrireLibres);
    // Retouche, bibliothèque, fiche de référence, doublage.
    await modifierScene(dossier, 0, "titre plus court", { appel: claude, controle: async () => [] });
    await garderScene(dossier, 2, { racine: mkdtempSync(join(tmpdir(), "ms-couts-biblio-")), appel: claude });
    await analyserReference([{ debut: 0, fin: 2, image }], claude, dossier);
    const copie = join(mkdtempSync(join(tmpdir(), "ms-couts-en-")), "film-en");
    await doublerFilm(dossier, copie, "en", claude);

    const postes = [...lireCouts(dossier).postes, ...lireCouts(copie).postes];
    expect(postes.map((p) => p.route).sort()).toEqual(["bibliotheque", "charte", "doublage", "fiche", "libre", "relecture", "retouche", "storyboard"]);
    const attendu = coutDe("claude-sonnet-5-5", { entree: 4000, sortie: 800, cacheLecture: 1200, cacheEcriture: 300 });
    for (const p of postes) {
      expect(p).toMatchObject({ poste: "claude", modele: "claude-sonnet-5-5", fournisseur: "API Anthropic (clé personnelle)", devise: "USD",
        jetons: { entree: 4000, sortie: 800, cacheLecture: 1200, cacheEcriture: 300 } });
      expect(p.cout).toBeCloseTo(attendu, 12);
      expect(p.quoi.length).toBeGreaterThan(3);
    }
    // La copie doublée ne garde que ses propres coûts.
    expect(lireCouts(copie).postes.map((p) => p.route)).toEqual(["doublage"]);
    expect(JSON.parse(readFileSync(join(copie, "projet.json"), "utf8")).langue).toBe("en");
  });
});
