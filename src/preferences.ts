// Préférences de l'utilisateur sur le disque : <données>/preferences.json, relu à chaque usage (le moteur, ses travaux et
// le serveur MCP sont des processus à part). Importer ce module branche la source commune.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DONNEES } from "./chemins";
import { appliquerPreferences, brancherPreferences, lirePreferences, type Preferences } from "./preferences-commun";

export { preferences, type Preferences } from "./preferences-commun";

/** null pendant les tests, qui ne doivent pas dépendre des réglages de la machine (MS_PREFERENCES pour les essayer). */
export const fichierPreferences = (): string | null => process.env.MS_PREFERENCES || (process.env.NODE_ENV === "test" ? null : join(DONNEES, "preferences.json"));

export function preferencesDuDisque(): Preferences {
  const f = fichierPreferences();
  if (!f || !existsSync(f)) return {};
  try { return lirePreferences(JSON.parse(readFileSync(f, "utf8"))); } catch { return {}; }
}

export function ecrirePreferences(changements: unknown): Preferences {
  const suite = appliquerPreferences(preferencesDuDisque(), changements);
  const f = fichierPreferences();
  if (!f) return suite;
  // Fichier entier ou rien : un travail peut le lire au même moment.
  writeFileSync(`${f}.tmp`, JSON.stringify(suite, null, 2));
  renameSync(`${f}.tmp`, f);
  return suite;
}

brancherPreferences(preferencesDuDisque);
