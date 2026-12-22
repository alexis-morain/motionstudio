// Stripe sans SDK (lot 1.2) : fetch, formulaires encodés comme l'API les attend, signature des webhooks (HMAC-SHA256),
// garde du mode (test seulement tant qu'un drapeau explicite n'est pas posé). Documentation lue le 15/12/2026 :
//   Managed Payments  https://docs.stripe.com/payments/managed-payments/set-up  (`managed_payments[enabled]=true` sur la
//                     session Checkout ; version d'API 2025-03-31.basil ou plus récente ; clé de produit avec un code fiscal éligible)
//   Signature         https://docs.stripe.com/webhooks#verify-manually  (en-tête Stripe-Signature : t=<epoch>,v1=<hex>[,v1=…] ;
//                     HMAC-SHA256 de « t.corps » avec le secret whsec_ ; tolérance 5 minutes par défaut)
import type { Env } from "./config";

/** Version d'API demandée à Stripe et posée sur l'endpoint de webhook par stripe-produits.ts : les charges ont donc la forme « basil ». */
export const VERSION_API_STRIPE = "2025-03-31.basil";
export const TOLERANCE_PAR_DEFAUT_S = 300;
const encodeur = new TextEncoder();

// ── Mode ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ConfigStripe = { ok: true; mode: "test" | "reel"; cle: string; base: string; secretWebhook: string | undefined }
  | { ok: false; code: "non-configure" | "mode-reel-refuse" | "configuration"; message: string };

/**
 * Le mode vient de la clé : sk_test_/rk_test_ = test ; sk_live_/rk_live_ = réel, refusé tant que STRIPE_MODE_REEL n'est pas
 * « oui » (la relecture juridique du mode crédits est bloquante avant tout paiement réel, décision du 8/12). Une autre clé
 * (le faux Stripe) n'est admise qu'avec STRIPE_URL en `ENV=local`. STRIPE_URL hors local est refusée : une clé ne part
 * jamais ailleurs que vers api.stripe.com en production.
 */
export function configStripe(env: Env): ConfigStripe {
  const cle = env.STRIPE_SECRET_KEY?.trim();
  if (!cle) return { ok: false, code: "non-configure", message: "Paiement non configuré (STRIPE_SECRET_KEY absente)." };
  if (env.STRIPE_URL && env.ENV !== "local") return { ok: false, code: "configuration", message: "STRIPE_URL n'est permise qu'en local." };
  const base = (env.STRIPE_URL ?? "https://api.stripe.com").replace(/\/$/, "");
  const secretWebhook = env.STRIPE_WEBHOOK_SECRET?.trim() || undefined;
  if (/^(sk|rk)_live_/.test(cle)) {
    if (env.STRIPE_MODE_REEL !== "oui") return { ok: false, code: "mode-reel-refuse", message: "Clé de production refusée : STRIPE_MODE_REEL n'est pas posé (relecture juridique du mode crédits à faire avant tout paiement réel)." };
    return { ok: true, mode: "reel", cle, base, secretWebhook };
  }
  if (/^(sk|rk)_test_/.test(cle)) return { ok: true, mode: "test", cle, base, secretWebhook };
  if (env.STRIPE_URL && env.ENV === "local") return { ok: true, mode: "test", cle, base, secretWebhook };
  return { ok: false, code: "configuration", message: "STRIPE_SECRET_KEY n'a pas la forme d'une clé Stripe (sk_test_… attendue)." };
}

// ── Formulaires ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type Parametres = { [cle: string]: string | number | boolean | undefined | Parametres | (string | number | boolean | Parametres)[] };

/** Encode comme Stripe : a[b][0][c]=v ; les valeurs absentes sont omises, les booléens écrits « true » / « false ». */
export function encoder(p: Parametres, prefixe = ""): string[] {
  const sortie: string[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    const nom = prefixe ? `${prefixe}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => {
      if (x !== null && typeof x === "object") sortie.push(...encoder(x as Parametres, `${nom}[${i}]`));
      else sortie.push(`${encodeURIComponent(`${nom}[${i}]`)}=${encodeURIComponent(String(x))}`);
    });
    else if (v !== null && typeof v === "object") sortie.push(...encoder(v as Parametres, nom));
    else sortie.push(`${encodeURIComponent(nom)}=${encodeURIComponent(String(v))}`);
  }
  return sortie;
}
export const corpsFormulaire = (p: Parametres) => encoder(p).join("&");

// ── Client ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export class ErreurStripe extends Error {
  constructor(readonly statut: number, readonly code: string, message: string) { super(message); }
}

export type ClientStripe = {
  get<T = Any>(chemin: string): Promise<T>;
  post<T = Any>(chemin: string, p: Parametres, idempotence?: string): Promise<T>;
};
// L'API Stripe renvoie des objets que le Worker lit en partie : typés au besoin à l'endroit où ils servent.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Any = any;

export function clientStripe(c: Extract<ConfigStripe, { ok: true }>, f: typeof fetch = (...a) => fetch(...a)): ClientStripe {
  const appeler = async <T>(methode: string, chemin: string, corps?: string, idempotence?: string): Promise<T> => {
    const r = await f(`${c.base}${chemin}`, {
      method: methode, body: corps,
      headers: {
        authorization: `Bearer ${c.cle}`, "stripe-version": VERSION_API_STRIPE,
        ...(corps !== undefined ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotence ? { "idempotency-key": idempotence } : {}),
      },
    });
    const texte = await r.text();
    let j: Any = {};
    try { j = texte ? JSON.parse(texte) : {}; } catch { /* réponse non JSON */ }
    if (!r.ok) throw new ErreurStripe(r.status, String(j?.error?.code ?? j?.error?.type ?? "stripe"), String(j?.error?.message ?? `Stripe a répondu ${r.status}`));
    return j as T;
  };
  return { get: (chemin) => appeler("GET", chemin), post: (chemin, p, idempotence) => appeler("POST", chemin, corpsFormulaire(p), idempotence) };
}

// ── Signature des webhooks ──────────────────────────────────────────────────────────────────────────────────────────
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const depuisHex = (h: string) => (/^([0-9a-f]{2})+$/i.test(h) ? Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16)) : null);
const cleHmac = (secret: string, usages: KeyUsage[]) => crypto.subtle.importKey("raw", encodeur.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usages);

/** En-tête Stripe-Signature d'un corps (le faux Stripe signe ainsi ses webhooks ; les tests aussi). */
export async function signerWebhook(corps: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  const mac = await crypto.subtle.sign("HMAC", await cleHmac(secret, ["sign"]), encodeur.encode(`${t}.${corps}`));
  return `t=${t},v1=${hex(mac)}`;
}

export type VerdictSignature = "ok" | "absente" | "illisible" | "trop-ancienne" | "fausse";

/**
 * Vérifie l'en-tête : horodatage dans la tolérance (dans les deux sens), au moins une signature v1 valide. La comparaison
 * passe par `subtle.verify`, à temps constant. Rien n'est lu du corps avant ce verdict.
 */
export async function verifierSignature(corps: string, entete: string | null, secret: string, toleranceS = TOLERANCE_PAR_DEFAUT_S, maintenant = Date.now()): Promise<VerdictSignature> {
  if (!entete) return "absente";
  let t = NaN;
  const v1: string[] = [];
  for (const part of entete.split(",")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t") t = Number(v);
    else if (k === "v1") v1.push(v);
  }
  if (!Number.isInteger(t) || t <= 0 || !v1.length) return "illisible";
  if (Math.abs(maintenant / 1000 - t) > toleranceS) return "trop-ancienne";
  const cle = await cleHmac(secret, ["verify"]);
  const donnees = encodeur.encode(`${t}.${corps}`);
  for (const s of v1) {
    const octets = depuisHex(s);
    if (octets && (await crypto.subtle.verify("HMAC", cle, octets, donnees))) return "ok";
  }
  return "fausse";
}
