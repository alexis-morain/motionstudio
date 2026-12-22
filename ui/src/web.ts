// Studio web (lot W3) : réglages propres au navigateur. Le studio est le même que le studio local ; `estWeb()` dit
// s'il tourne sans serveur (posé par ui/web/main.tsx). Sauvegarde R2 : adresse du service et session gardées dans
// le navigateur ; sans elles, les projets restent dans OPFS seulement.
import { stockageOpfs } from "../../src/stockage/opfs";
import { fetchGarde } from "../../src/claude/garde-cle";
import { clientHttp, restaurerAbsents, sauvegarder, type CacheEmpreintes } from "../../src/stockage/sauvegarde";

export const estWeb = () => (globalThis as { MS_WEB?: boolean }).MS_WEB === true;

/**
 * Garde de la page (plan 11.5, retour du checker W7) : toute requête vers le service (Claude, voix, transcription,
 * sauvegarde, compte) est vérifiée avant de partir ; une clé Anthropic dans un en-tête ou un corps texte la fait refuser.
 */
export function installerGardeCle() {
  const g = globalThis as { fetch: typeof fetch; msGardeCle?: boolean };
  if (g.msGardeCle) return;
  g.fetch = fetchGarde(g.fetch.bind(globalThis), () => lireReglageSauvegarde()?.service);
  g.msGardeCle = true;
}

export type ReglageSauvegarde = { service: string; session: string };
const CLE = "ms-sauvegarde";
export function lireReglageSauvegarde(): ReglageSauvegarde | null {
  try { const r = JSON.parse(localStorage.getItem(CLE) ?? "null"); return r?.service && r?.session ? r : null; } catch { return null; }
}
export function poserReglageSauvegarde(r: ReglageSauvegarde | null) {
  if (r) localStorage.setItem(CLE, JSON.stringify(r)); else localStorage.removeItem(CLE);
}

// Adresse d'un service facultatif, saisie dans les réglages avant la connexion (vide par défaut, même en version publique).
const CLE_ADRESSE = "ms-service-adresse";
export const lireServiceSaisi = (): string => localStorage.getItem(CLE_ADRESSE) ?? "";
export function poserServiceSaisi(adresse: string) {
  if (adresse) localStorage.setItem(CLE_ADRESSE, adresse); else localStorage.removeItem(CLE_ADRESSE);
}

export type EtatSauvegarde = { etat: "inactive" | "en-cours" | "a-jour" | "erreur"; message?: string; date?: number };
let etat: EtatSauvegarde = { etat: "inactive" };
const ecouteurs = new Set<(e: EtatSauvegarde) => void>();
export const suivreSauvegarde = (f: (e: EtatSauvegarde) => void) => { ecouteurs.add(f); f(etat); return () => ecouteurs.delete(f); };
const poser = (e: EtatSauvegarde) => { etat = e; for (const f of ecouteurs) f(e); (globalThis as { msSauvegarde?: EtatSauvegarde }).msSauvegarde = e; };

const cache: CacheEmpreintes = new Map();
const enAttente = new Set<string>();
let minuteur: ReturnType<typeof setTimeout> | undefined;
let chaine: Promise<unknown> = Promise.resolve();

// Après chaque écriture : sauvegarde du projet une seconde plus tard (les écritures rapprochées partent ensemble).
export function programmerSauvegarde(projet: string, delaiMs = 1000) {
  const r = lireReglageSauvegarde();
  if (!r) return;
  enAttente.add(projet);
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { chaine = chaine.then(sauvegarderEnAttente); }, delaiMs);
}

export async function sauvegarderEnAttente() {
  const r = lireReglageSauvegarde();
  if (!r || !enAttente.size) return;
  const client = clientHttp(r.service, r.session);
  const s = stockageOpfs();
  poser({ etat: "en-cours" });
  try {
    const locaux = new Set(await s.projets());
    for (const p of [...enAttente]) {
      enAttente.delete(p);
      if (locaux.has(p)) await sauvegarder(s, p, client, cache);
      else await client.supprimerProjet(p);
    }
    poser({ etat: "a-jour", date: Date.now() });
  } catch (e) {
    poser({ etat: "erreur", message: String((e as Error).message) });
  }
}

// Au lancement : les projets sauvegardés absents d'OPFS reviennent (autre appareil, données effacées par Safari).
export async function restaurerAuLancement(): Promise<string[]> {
  const r = lireReglageSauvegarde();
  if (!r) return [];
  try {
    poser({ etat: "en-cours" });
    const revenus = await restaurerAbsents(stockageOpfs(), clientHttp(r.service, r.session));
    poser({ etat: "a-jour", date: Date.now(), message: revenus.length ? `${revenus.length} projet(s) revenu(s) de la sauvegarde` : undefined });
    return revenus;
  } catch (e) {
    poser({ etat: "erreur", message: String((e as Error).message) });
    return [];
  }
}
