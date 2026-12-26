// Préférences de l'utilisateur, réglées dans la page Réglages du studio (jamais par le code ni un .env). Rien de secret :
// les clés restent dans la fenêtre de réglages de l'app, chiffrées. Lues au moment de servir, sans relancer le moteur.
// Partie pure, partagée par le moteur (preferences.ts, disque) et le studio web (ui/src/preferences.ts, navigateur).
import type { VoixOff } from "./voix/gratuite";

/** Chrome de rendu vu bloqué : son chemin, sa taille et sa date (un Chrome mis à jour est réessayé), et quand. */
export type ChromeBloque = { chemin: string; taille: number; date: number; vu: number };

export type Preferences = {
  langue?: "fr" | "en"; // langue de l'interface, pour la fenêtre de réglages de l'app ; absente : celle du système
  voix?: VoixOff; // voix off proposée à la création d'un film
  prononciations?: [string, string][]; // « mot écrit », « ce que la voix lit »
  plafonds?: { modele?: number; musique?: number; images?: number }; // par film ; 0 : sans plafond
  rendu?: "web" | "serveur"; // absent : choix automatique
  chromeBloque?: ChromeBloque; // tenu par le moteur (chrome-sonde.ts) : un constat, jamais un programme à lancer
};
export const POSTES_REGLABLES = ["modele", "musique", "images"] as const;
export const PLAFOND_MAX = 1000;
export const PRONONCIATIONS_MAX = 300;

const refus = (quoi: string) => new Error(`préférence invalide : ${quoi}`);
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const ligne = (x: unknown, max: number): x is string => typeof x === "string" && !!x.trim() && x.length <= max && !/[\r\n]/.test(x);

const CHAMPS: { [K in keyof Required<Preferences>]: (v: unknown) => Required<Preferences>[K] } = {
  langue: (v) => { if (v !== "fr" && v !== "en") throw refus("langue"); return v; },
  rendu: (v) => { if (v !== "web" && v !== "serveur") throw refus("moteur de rendu"); return v; },
  voix: (v) => {
    if (!objet(v) || !["mac", "elevenlabs", "gratuite"].includes(String(v.moteur)) || !ligne(v.voix, 120)) throw refus("voix");
    return { moteur: v.moteur as VoixOff["moteur"], voix: v.voix.trim() };
  },
  plafonds: (v) => {
    if (!objet(v)) throw refus("plafonds");
    const r: Record<string, number> = {};
    for (const [k, n] of Object.entries(v)) {
      if (!(POSTES_REGLABLES as readonly string[]).includes(k)) throw refus(`plafond « ${k} »`);
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > PLAFOND_MAX) throw refus(`montant du plafond (0 à ${PLAFOND_MAX})`);
      r[k] = n;
    }
    return r;
  },
  chromeBloque: (v) => {
    if (!objet(v) || !ligne(v.chemin, 2000) || ![v.taille, v.date, v.vu].every((n) => typeof n === "number" && Number.isFinite(n))) throw refus("Chrome bloqué");
    return { chemin: v.chemin, taille: v.taille as number, date: v.date as number, vu: v.vu as number };
  },
  prononciations: (v) => {
    if (!Array.isArray(v) || v.length > PRONONCIATIONS_MAX) throw refus(`prononciations (${PRONONCIATIONS_MAX} au plus)`);
    const parMot = new Map<string, [string, string]>();
    for (const e of v) {
      if (!Array.isArray(e) || e.length !== 2 || !ligne(e[0], 80) || !ligne(e[1], 200) || e[0].includes("=")) throw refus("prononciation : un mot et sa lecture");
      parMot.set(e[0].trim().toLowerCase(), [e[0].trim(), e[1].trim()]);
    }
    return [...parMot.values()];
  },
};

/** Lecture tolérante : un champ abîmé ou inconnu est ignoré (défaut), les autres restent. */
export function lirePreferences(brut: unknown): Preferences {
  if (!objet(brut)) return {};
  const r: Record<string, unknown> = {};
  for (const [k, lire] of Object.entries(CHAMPS)) {
    if (brut[k] === undefined) continue;
    if (k === "plafonds" && objet(brut[k])) {
      // Un montant abîmé ne fait pas perdre les deux autres.
      const bons = Object.entries(brut[k]).filter(([p, n]) => { try { CHAMPS.plafonds({ [p]: n }); return true; } catch { return false; } });
      if (bons.length) r[k] = Object.fromEntries(bons);
      continue;
    }
    try { r[k] = lire(brut[k]); } catch { /* défaut */ }
  }
  return r as Preferences;
}

/** Préférences avec les changements demandés ; null remet le défaut. Valeur invalide ou champ inconnu : erreur. */
export function appliquerPreferences(actuelles: Preferences, changements: unknown): Preferences {
  if (!objet(changements)) throw refus("objet attendu");
  const r: Record<string, unknown> = { ...actuelles };
  for (const [k, v] of Object.entries(changements)) {
    if (!Object.hasOwn(CHAMPS, k)) throw refus(`« ${k} »`);
    if (v === null) { delete r[k]; continue; }
    if (k === "plafonds" && objet(v)) {
      const fusion = Object.fromEntries(Object.entries({ ...actuelles.plafonds, ...v }).filter(([, n]) => n !== null));
      if (Object.keys(fusion).length) r[k] = CHAMPS.plafonds(fusion); else delete r[k];
      continue;
    }
    r[k] = CHAMPS[k as keyof Preferences](v);
  }
  return r as Preferences;
}

// D'où viennent les préférences : branché une fois par le moteur (disque) ou le studio web (navigateur).
let source: () => Preferences = () => ({});
export const brancherPreferences = (f: () => Preferences) => { source = f; };
export const preferences = (): Preferences => source();
