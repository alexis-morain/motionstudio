// Demandes de modification : ce que partagent le moteur et le studio web, et le fil des demandes passées d'un film
// (lot B4, demandes.json, la plus récente d'abord). Pur : ni fichier ni réseau.
import { ErreurClaude } from "../claude/types";
import type { Scene } from "../film/schema";

export const FICHIER_FIL = "demandes.json";
export const FIL_MAX = 50;
const ETATS = ["faite", "refusee", "annulee"] as const;
/** `scene` : position au moment de la demande (1 pour la première). `version` : fichier d'historique/ gardé avant elle. */
export type DemandePassee = { date: string; scene: number; texte: string; etat: (typeof ETATS)[number]; version?: string; raison?: string };

export function filDepuis(texte: string | null): DemandePassee[] {
  let x: unknown;
  try { x = JSON.parse(texte ?? "[]"); } catch { return []; }
  return Array.isArray(x) ? x.filter((e) => e && typeof e.texte === "string" && typeof e.date === "string" && Number.isInteger(e.scene) && ETATS.includes(e.etat)) : [];
}
export const ajouterAuFil = (fil: DemandePassee[], d: DemandePassee): DemandePassee[] => [d, ...fil].slice(0, FIL_MAX);
export const marquerAnnulee = (fil: DemandePassee[], version: string): DemandePassee[] =>
  fil.map((d) => (d.version === version && d.etat === "faite" ? { ...d, etat: "annulee" } : d));

/** Joue une demande et note son issue. Une consigne seulement relevée (pilotage MCP) n'est pas une demande refusée. */
export async function avecFil<T extends { version: string }>(scene: number, texte: string, noter: (d: DemandePassee) => void | Promise<void>, jouer: () => Promise<T>): Promise<T> {
  const base = { scene, texte };
  try {
    const r = await jouer();
    await noter({ date: new Date().toISOString(), ...base, etat: "faite", version: r.version });
    return r;
  } catch (e) {
    if (!(e instanceof ErreurClaude && (e.code === "capture" || e.code === "mcp"))) {
      await noter({ date: new Date().toISOString(), ...base, etat: "refusee", raison: String((e as Error)?.message ?? e).slice(0, 600) });
    }
    throw e;
  }
}

// Ce qui relève des réglages du film, pas d'une scène : renvoyé vers le bon onglet.
const GLOBALES: [RegExp, string][] = [
  [/\b(9:16|16:9|4:5|1:1|format|vertical|carré|paysage)\b/i, "le format se change en haut du studio (ou --format)"],
  [/\bvoix off\b|\bvoix (de|d’|d')?\s?(femme|homme)|\bchange[rz]? la voix\b/i, "la voix se règle dans l’onglet Audio"],
  [/\bdurée du film\b|\bfilm (plus )?(court|long)\b/i, "la durée du film se règle à la création ou dans les durées des scènes"],
  [/\bmusique\b/i, "la musique se choisit dans l’onglet Export"],
];
export function demandeGlobale(demande: string): string | null {
  // Un texte du film cité dans la demande (clic dans l'aperçu, lot B3) n'est pas une consigne : « Cours de musique ».
  const consigne = demande.replace(/«[^»]*»|“[^”]*”/g, " ");
  return GLOBALES.find(([r]) => r.test(consigne))?.[1] ?? null;
}

// Champs de fichiers d'une scène : gardés tels quels, le modèle ne choisit pas les fichiers.
export function garderFichiers(avant: Scene, apres: Record<string, unknown>): Record<string, unknown> {
  const r = { ...apres };
  for (const k of ["capture", "desktop", "mobile", "image", "fichier", "debut"] as const) if (k in avant) r[k] = (avant as Record<string, unknown>)[k];
  if (avant.type === "sections" && Array.isArray(r.cartes)) {
    r.cartes = (r.cartes as { legende?: string }[]).map((c, i) => ({ ...c, image: avant.cartes[Math.min(i, avant.cartes.length - 1)].image }));
  }
  const voix = r.voix as { texte?: string } | undefined;
  if (avant.voix?.texte && voix?.texte === avant.voix.texte) r.voix = avant.voix; // même texte : même fichier, même durée
  else if (voix?.texte) r.voix = { texte: voix.texte };
  return r;
}
