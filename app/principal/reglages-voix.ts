// Réglages de l'app hors modèle d'IA : clé ElevenLabs (chiffrée comme les autres), dossier des films. Sans Electron, pour
// les tests. La clé n'est jamais rendue à la page, le dossier n'est écrit que par le processus principal.
import { accessSync, constants, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { dossierDesFilms, FICHIER_DOSSIER_FILMS } from "../../src/chemins-app";

/** Clé collée : une seule ligne sans espace, jamais affichée. null : retirer. */
export function lireCleElevenLabs(brut: unknown): string | null {
  if (brut === null) return null;
  const v = String(brut).trim();
  if (!/^[A-Za-z0-9_-]{16,200}$/.test(v)) throw new Error("clé invalide : une seule ligne, sans espace");
  return v;
}

/** « Tester » : liste les voix du compte, sans rien synthétiser (gratuit). */
export async function testerElevenLabs(cle: string | undefined, appel: typeof fetch = fetch): Promise<{ voix: number }> {
  if (!cle) throw new Error("aucune clé ElevenLabs enregistrée");
  const r = await appel("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": cle }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r) throw new Error("ElevenLabs ne répond pas : vérifie ta connexion");
  if (r.status === 401 || r.status === 403) throw new Error("ElevenLabs refuse cette clé : vérifie-la, et qu'elle a le droit de lire les voix et de créer de l'audio");
  if (!r.ok) throw new Error(`ElevenLabs : erreur ${r.status}`);
  return { voix: ((await r.json()) as { voices?: unknown[] }).voices?.length ?? 0 };
}

const dedans = (enfant: string, parent: string) => { const r = relative(parent, enfant); return r === "" || (r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r)); };
export const nombreDeFilms = (dossier: string): number =>
  existsSync(dossier) ? readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(dossier, d.name, "projet.json"))).length : 0;

export type EtatFilms = { dossier: string; parDefaut: boolean; absent: string | null };
/** Dossier en service ; `absent` : le dossier choisi, s'il n'est plus là (disque débranché). */
export function etatFilms(donnees: string, choisi: string | null): EtatFilms {
  const dossier = dossierDesFilms({}, donnees);
  return { dossier, parDefaut: dossier === join(donnees, "films"), absent: choisi && dossier !== choisi ? choisi : null };
}

/** Change le dossier des films ; null : celui de l'app. `copier` : les films déjà faits y sont copiés, les originaux restent. */
export async function changerDossierFilms(donnees: string, nouveau: string | null, copier = false): Promise<string> {
  const fichier = join(donnees, FICHIER_DOSSIER_FILMS);
  const ancien = dossierDesFilms({}, donnees);
  const cible = nouveau ?? join(donnees, "films");
  if (nouveau !== null) {
    if (!isAbsolute(nouveau) || !existsSync(nouveau) || !statSync(nouveau).isDirectory()) throw new Error("ce dossier n'existe pas");
    if (/[\r\n]/.test(nouveau)) throw new Error("ce dossier n'existe pas");
    if (cible !== ancien && (dedans(cible, ancien) || dedans(ancien, cible))) throw new Error("choisis un dossier séparé de l'ancien (ni dedans, ni au-dessus)");
    try { accessSync(nouveau, constants.W_OK); } catch { throw new Error("l'app ne peut pas écrire dans ce dossier"); }
  }
  mkdirSync(cible, { recursive: true });
  // Copie d'abord : si elle échoue (disque plein), le réglage ne change pas. Un film du même nom déjà là n'est pas touché.
  if (copier && cible !== ancien) {
    for (const d of readdirSync(ancien, { withFileTypes: true })) {
      if (!d.isDirectory() || !existsSync(join(ancien, d.name, "projet.json")) || existsSync(join(cible, d.name))) continue;
      // Sous un nom provisoire, puis renommé : une copie coupée ne laisse pas un film à moitié copié sous son vrai nom.
      const enCours = join(cible, `.copie-${d.name}`);
      rmSync(enCours, { recursive: true, force: true });
      await cp(join(ancien, d.name), enCours, { recursive: true });
      renameSync(enCours, join(cible, d.name));
    }
  }
  if (nouveau === null) rmSync(fichier, { force: true }); else writeFileSync(fichier, nouveau);
  return cible;
}
