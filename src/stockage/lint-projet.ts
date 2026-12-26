// lint.json d'un projet du studio web (finitions web) : dernier contrôle de mise en page, avec l'empreinte du storyboard
// contrôlé ; « à jour » tant que storyboard.json n'a pas changé. Même forme que le studio local (src/serveur/api.ts).
import { avisLint, empreinteFilmWeb, messagesLint, type LintScene } from "../film/lint-commun";
import { preparerFilm } from "../film/preparation";
import { lireJson, lireTexte, type Stockage } from "./stockage";

async function empreinteDuStoryboard(s: Stockage, nom: string): Promise<{ empreinte: string; format: string } | null> {
  const t = await lireTexte(s, nom, "storyboard.json");
  if (t === null) return null;
  try { const f = preparerFilm(JSON.parse(t)).film; return { empreinte: empreinteFilmWeb(f), format: f.format }; } catch { return null; }
}

/** Écrit lint.json pour le storyboard enregistré du projet (à appeler après son écriture). */
export async function ecrireLintProjet(s: Stockage, nom: string, scenes: LintScene[]): Promise<void> {
  const e = await empreinteDuStoryboard(s, nom);
  if (!e) return;
  await s.ecrire(nom, "lint.json", JSON.stringify({ date: new Date().toISOString(), format: e.format, empreinte: e.empreinte, scenes }, null, 2));
}

export type LintProjet = { date: string; format: string; empreinte: string; scenes: LintScene[]; aJour: boolean; messages: string[]; avis: string[] };
/** Dernier contrôle du projet, dit « à jour » si le storyboard n'a pas changé depuis ; null sans contrôle. */
export async function lireLintProjet(s: Stockage, nom: string): Promise<LintProjet | null> {
  const l = await lireJson<Omit<LintProjet, "aJour" | "messages" | "avis">>(s, nom, "lint.json");
  if (!l || !Array.isArray(l.scenes)) return null;
  const e = await empreinteDuStoryboard(s, nom);
  return { ...l, aJour: !!e && e.empreinte === l.empreinte, messages: messagesLint(l.scenes), avis: avisLint(l.scenes) };
}
