// Préférences dans l'interface : studio local et app, écrites par l'API du moteur (preferences.json) ; studio web, gardées
// dans ce navigateur, et branchées sur la source commune pour la voix, les prononciations et le plafond du modèle.
import { appliquerPreferences, brancherPreferences, lirePreferences, type Preferences } from "../../src/preferences-commun";
import { estWeb } from "./web";

const CLE = "ms-preferences";
export function preferencesWeb(): Preferences {
  try { return lirePreferences(JSON.parse(localStorage.getItem(CLE) ?? "{}")); } catch { return {}; }
}
export function ecrirePreferencesWeb(changements: unknown): Preferences {
  const suite = appliquerPreferences(preferencesWeb(), changements);
  localStorage.setItem(CLE, JSON.stringify(suite));
  return suite;
}
if (estWeb()) brancherPreferences(preferencesWeb);

/** Plafonds réglés, joints aux requêtes du studio web : son API tourne dans le service worker, sans accès à localStorage. */
export function entetesPlafonds(): Record<string, string> {
  if (!estWeb()) return {};
  const p = preferencesWeb().plafonds ?? {};
  return { ...(p.modele !== undefined ? { "x-ms-plafond-modele": String(p.modele) } : {}), ...(p.images !== undefined ? { "x-ms-plafond-images": String(p.images) } : {}) };
}
