// Clé d'appareil (lot 1.3, retour du checker, point 3) : chaque installation tire sa paire Ed25519 ; la publique part au
// Worker avec une preuve de possession (signature d'un horodatage), le Worker l'enregistre (nombre d'appareils borné
// par compte) et la met dans le jeton de forfait. Le client refuse un jeton qui porte une autre clé que la sienne :
// copier son jeton sur une autre machine ne suffit plus. Navigateur et Bun.
import { genererClesForfait, signerTexte, verifierTexte } from "./jeton";

export type CleAppareil = { privee: string; publique: string };
export const neuveCleAppareil = (): Promise<CleAppareil> => genererClesForfait();

export const texteDePreuve = (date: string) => `ms-appareil:${date}`;
export const ECART_PREUVE_MS = 5 * 60_000;

/** En-têtes de la demande de jeton : clé publique, date, signature de « ms-appareil:<date> ». */
export async function enTetesAppareil(c: CleAppareil, maintenant = new Date()): Promise<Record<string, string>> {
  const date = maintenant.toISOString();
  return { "x-appareil": c.publique, "x-appareil-date": date, "x-appareil-preuve": await signerTexte(texteDePreuve(date), c.privee) };
}

/** Côté Worker : la preuve est-elle signée par la clé annoncée, à moins de 5 minutes de l'heure du service ? */
export async function verifierPreuve(enTetes: Headers, maintenant = new Date()): Promise<string | null> {
  const cle = enTetes.get("x-appareil") ?? "", date = enTetes.get("x-appareil-date") ?? "", preuve = enTetes.get("x-appareil-preuve") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(cle) || !preuve) return null;
  const t = Date.parse(date);
  if (!Number.isFinite(t) || Math.abs(t - maintenant.getTime()) > ECART_PREUVE_MS) return null;
  return (await verifierTexte(texteDePreuve(date), preuve, cle)) ? cle : null;
}

const CLE_NAVIGATEUR = "ms-appareil";
/** Studio web : paire gardée dans le stockage local du domaine du studio (le cadre des scènes n'y a pas accès). */
export async function appareilDuNavigateur(): Promise<CleAppareil> {
  try { const c = JSON.parse(localStorage.getItem(CLE_NAVIGATEUR) ?? "null"); if (c?.privee && c?.publique) return c; } catch { /* refaite */ }
  const c = await neuveCleAppareil();
  localStorage.setItem(CLE_NAVIGATEUR, JSON.stringify(c));
  return c;
}
