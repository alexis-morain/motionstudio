// Voix gratuite (décision W-2, lot 0.6) : Piper dans la page, voix choisies à l'oreille (comparaison :
// essais/version-web/voix/README.md). Français fr_FR-siwis-medium (CC BY 4.0, crédit dans CREDITS.txt), anglais
// en_US-john-medium (domaine public). Bibliothèque, WASM et modèles viennent de nos fichiers (src/web/piper.ts,
// src/voix/piper-modeles.ts), jamais d'un CDN public. MeloTTS (Workers AI, déprécié par Cloudflare) reste possible
// par le service, non choisi.
import { preferences } from "../preferences-commun";

export type ReglageVoixGratuite =
  | { moteur: "piper"; voix: Record<string, string> }
  | { moteur: "melotts" };

export const VOIX_GRATUITE: ReglageVoixGratuite | null = {
  moteur: "piper",
  voix: { fr: "fr_FR-siwis-medium", en: "en_US-john-medium" },
};

export const MESSAGE_SANS_VOIX_GRATUITE =
  "La voix gratuite n'est pas encore choisie (Piper ou MeloTTS, à l'écoute). En attendant : laisse le film sans voix off, ou branche un service pour les voix ElevenLabs.";

export class ErreurVoix extends Error {}

/** Le réglage, ou une erreur au message clair s'il est vide. */
export function reglageVoixGratuite(r: ReglageVoixGratuite | null = VOIX_GRATUITE): ReglageVoixGratuite {
  if (!r) throw new ErreurVoix(MESSAGE_SANS_VOIX_GRATUITE);
  return r;
}

/** Voix Piper pour une langue (« fr », « en ») ; erreur claire si la langue n'a pas de voix. */
export function voixPiper(r: Extract<ReglageVoixGratuite, { moteur: "piper" }>, langue: string): string {
  const v = r.voix[langue.slice(0, 2)];
  if (!v) throw new ErreurVoix(`pas de voix gratuite en « ${langue} » : choisis une voix ElevenLabs pour cette langue`);
  return v;
}

export type VoixOff = { moteur: "mac" | "elevenlabs" | "gratuite"; voix: string };

/**
 * Voix off par défaut : celle réglée par l'utilisateur, sinon celle de la plateforme (lot 0.6) : sous Windows, la voix gratuite (Piper, dans la fenêtre de l'app),
 * car `say` n'y existe pas ; ailleurs (Mac), la voix du Mac, la voix gratuite restant au choix.
 */
export function voixParDefaut(plateforme: string = process.platform): VoixOff {
  const reglee = preferences().voix;
  if (reglee && !(reglee.moteur === "mac" && plateforme !== "darwin")) return reglee;
  return plateforme === "win32" ? { moteur: "gratuite", voix: "defaut" } : { moteur: "mac", voix: "Thomas" };
}
