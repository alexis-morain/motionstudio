// Garde « jamais de clé vers le service » (plan 11.5, retour du checker W7 ; étendue aux clés des autres fournisseurs au lot F1). Une seule détection, partagée par
// le client Claude du service (worker-commun.ts), le client de sauvegarde (src/stockage/sauvegarde.ts), la garde de
// toutes les requêtes de la page vers le service (ui/src/web.ts) et le service lui-même (refus d'un fichier sauvegardé
// qui en contient une). Pur.

// Caractères invisibles qui couperaient une clé collée (espace de largeur nulle, joint, gluon, BOM, trait d'union
// conditionnel) : retirés avant la recherche.
const INVISIBLES = /[­​-‍⁠﻿]/g;
// Une vraie clé (sk-ant-api03-…, sk-ant-admin01-…) dépasse 90 caractères : préfixe, puis au moins 80 caractères de
// clé. Casse ignorée. Moins long : une mention de la forme d'une clé, pas une clé.
const CLE_ANTHROPIC = /sk-ant-[a-z0-9_-]{80,}/i;
// Clés des autres fournisseurs (lot F1) : préfixe puis une longue suite, comme les vraies (sk-proj-… 150 caractères et
// plus, sk-… de 48, sk-or-v1-… de 64, gsk_… de 52, AIza… de 39, DeepSeek sk-… de 35). Une mention courte (« sk-proj-… »,
// « le préfixe gsk_ ») ne suffit pas. Le préfixe ne doit pas faire partie d'un mot (task-, disk-) ; la clé Google est
// bornée des deux côtés pour ne pas sortir d'une image en base64.
// Jeton de l'abonnement ChatGPT (lot F7) : un JWT (access ou ID token), trois morceaux base64url dont les deux premiers
// commencent par « eyJ » ({"…), de 200 caractères au moins en tout. Un exemple court de documentation ne suffit pas.
const JWT_LONG = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{40,}(?![A-Za-z0-9_-])/;
const CLES_FOURNISSEURS = [
  /(?<![a-z0-9])sk-(?:proj|svcacct|admin)-[a-z0-9_-]{40,}/i,
  /(?<![a-z0-9])sk-or-v1-[a-z0-9]{40,}/i,
  /(?<![a-z0-9])sk-(?!ant-|or-|proj-|svcacct-|admin-)[a-z0-9]{40,}/i,
  /(?<![a-z0-9])sk-[a-f0-9]{32}(?![a-z0-9])/,
  /(?<![a-z0-9])gsk_[a-z0-9]{40,}/i,
  /(?<![A-Za-z0-9_-])AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/,
];

export const sansInvisibles = (t: string) => t.replace(INVISIBLES, "");
export const contientCle = (texte: string) => {
  const t = sansInvisibles(texte);
  return CLE_ANTHROPIC.test(t) || CLES_FOURNISSEURS.some((r) => r.test(t)) || (t.length >= 200 && JWT_LONG.test(t));
};

export class ErreurCleVersService extends Error {
  readonly code = "cle-vers-service";
  readonly definitive = true;
  constructor(ou: string) {
    super(`requête vers le service refusée : elle porte une clé Anthropic (${ou}). La clé du client ne part jamais au service ; retire-la du texte.`);
  }
}

/** Refuse une requête vers le service qui porte une clé : en-tête x-api-key, clé dans un en-tête ou dans le corps texte. */
export function verifierSansCle(entetes: Record<string, string>, corps: string) {
  if (Object.keys(entetes).some((k) => k.toLowerCase() === "x-api-key")) throw new ErreurCleVersService("en-tête x-api-key");
  if (Object.values(entetes).some((v) => contientCle(v))) throw new ErreurCleVersService("en-tête");
  if (contientCle(corps)) throw new ErreurCleVersService("corps de la requête");
}

// Fichiers lus comme du texte pour la recherche (les médias ne portent pas de texte saisi).
export const CHEMIN_TEXTE = /\.(json|md|txt|log|srt|vtt|tsx|ts|js|csv|html|svg)$/i;
export const TAILLE_MAX_LUE = 20 * 1024 * 1024;

/** Le contenu d'un fichier (texte d'après son chemin) contient-il une clé ? Les gros fichiers et les médias : non lus. */
export async function fichierAvecCle(chemin: string, donnees: Blob | ArrayBuffer): Promise<boolean> {
  if (!CHEMIN_TEXTE.test(chemin)) return false;
  const taille = donnees instanceof Blob ? donnees.size : donnees.byteLength;
  if (taille > TAILLE_MAX_LUE) return false;
  const texte = donnees instanceof Blob ? await donnees.text() : new TextDecoder().decode(donnees);
  return contientCle(texte);
}

/** Corps d'une requête lisible sans le consommer : texte, ou objet sérialisable ; null pour les flux et binaires. */
async function texteDuCorps(corps: unknown): Promise<string | null> {
  if (corps == null) return "";
  if (typeof corps === "string") return corps;
  if (corps instanceof URLSearchParams) return corps.toString();
  if (corps instanceof Blob) return corps.size <= TAILLE_MAX_LUE && /^(text\/|application\/(json|octet-stream)|$)/.test(corps.type) ? corps.text() : null;
  if (corps instanceof FormData) {
    const parts: string[] = [];
    for (const [k, v] of corps.entries()) parts.push(k, typeof v === "string" ? v : (await texteDuCorps(v)) ?? "");
    return parts.join("\n");
  }
  return null;
}

/**
 * fetch gardé : toute requête vers l'origine du service (donnée par `service()`, au moment de l'appel) passe par
 * `verifierSansCle` ; refusée, elle ne part pas. Les autres requêtes passent telles quelles.
 */
export function fetchGarde(f: typeof fetch, service: () => string | null | undefined): typeof fetch {
  return (async (entree: RequestInfo | URL, init?: RequestInit) => {
    const base = service();
    const url = entree instanceof Request ? entree.url : String(entree);
    let origine = "";
    try { origine = new URL(url, typeof location === "undefined" ? undefined : location.href).origin; } catch { /* adresse illisible : laissée au fetch */ }
    if (base && origine && origine === new URL(base).origin) {
      const h = new Headers(init?.headers ?? (entree instanceof Request ? entree.headers : undefined));
      const entetes: Record<string, string> = {};
      h.forEach((v, k) => { entetes[k] = v; });
      const corps = init?.body !== undefined ? await texteDuCorps(init.body) : entree instanceof Request ? await entree.clone().text() : "";
      verifierSansCle(entetes, corps ?? "");
    }
    return f(entree as RequestInfo, init);
  }) as typeof fetch;
}
