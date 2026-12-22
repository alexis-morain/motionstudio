// Jeton de forfait (lot 1.3) : le Worker signe le forfait du compte et ses limites avec sa clé privée Ed25519
// (secret FORFAIT_CLE_PRIVEE) ; l'app et le studio web le vérifient avec la clé publique. Le client ne peut pas
// fabriquer ni modifier un jeton sans la clé privée, qui ne quitte jamais le Worker. Ce que la signature ne protège
// pas : le code qui la vérifie, sur la machine du client (voir docs/sessions/lot-forfaits.md, « ce qui est vérifiable »).
// Format : ms1.<contenu JSON en base64url>.<signature en base64url>. WebCrypto seulement : Worker, Bun et navigateur.
import { lireLimites, type Limites } from "./limites";

// `appareil` : clé publique de l'installation qui a demandé le jeton (src/forfait/appareil.ts) ; le jeton ne vaut que
// sur elle (retour du checker, point 3).
export type ContenuJeton = { v: 1; compte: string; appareil: string; limites: Limites; emis: string; expire: string };
export type Verification = { ok: true; contenu: ContenuJeton } | { ok: false; raison: string };

const ALGO = { name: "Ed25519" } as const;

function versB64url(o: Uint8Array): string {
  let s = "";
  for (const x of o) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deB64url(t: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(t)) throw new Error("base64url invalide");
  const s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const tampon = (o: Uint8Array) => o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength) as ArrayBuffer;

/** Paire neuve : clé privée PKCS#8 et clé publique brute (32 octets), en base64url. `admin.ts cle-forfait`. */
export async function genererClesForfait(): Promise<{ privee: string; publique: string }> {
  const p = (await crypto.subtle.generateKey(ALGO, true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    privee: versB64url(new Uint8Array(await crypto.subtle.exportKey("pkcs8", p.privateKey))),
    publique: versB64url(new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey))),
  };
}

/** Clé publique tirée de la clé privée (le JWK d'une clé privée Ed25519 porte sa partie publique, `x`). */
export async function clePubliqueDe(clePrivee: string): Promise<string> {
  const cle = await crypto.subtle.importKey("pkcs8", tampon(deB64url(clePrivee)), ALGO, true, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", cle);
  if (!jwk.x) throw new Error("clé privée sans partie publique");
  return jwk.x;
}

export async function signerJeton(c: ContenuJeton, clePrivee: string): Promise<string> {
  const cle = await crypto.subtle.importKey("pkcs8", tampon(deB64url(clePrivee)), ALGO, false, ["sign"]);
  const contenu = versB64url(new TextEncoder().encode(JSON.stringify(c)));
  const signature = new Uint8Array(await crypto.subtle.sign(ALGO, cle, tampon(new TextEncoder().encode(`ms1.${contenu}`))));
  return `ms1.${contenu}.${versB64url(signature)}`;
}

export async function verifierJeton(jeton: string, clePublique: string, maintenant = new Date()): Promise<Verification> {
  const m = /^ms1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(jeton.trim());
  if (!m) return { ok: false, raison: "jeton de forfait illisible" };
  let cle: CryptoKey;
  try { cle = await crypto.subtle.importKey("raw", tampon(deB64url(clePublique)), ALGO, false, ["verify"]); } catch { return { ok: false, raison: "clé publique de forfait invalide" }; }
  let bon = false;
  try { bon = await crypto.subtle.verify(ALGO, cle, tampon(deB64url(m[2])), tampon(new TextEncoder().encode(`ms1.${m[1]}`))); } catch { bon = false; }
  if (!bon) return { ok: false, raison: "signature du jeton de forfait invalide" };
  let brut: Record<string, unknown>;
  try { brut = JSON.parse(new TextDecoder().decode(deB64url(m[1]))); } catch { return { ok: false, raison: "jeton de forfait illisible" }; }
  const limites = lireLimites(brut.limites);
  if (brut.v !== 1 || typeof brut.compte !== "string" || typeof brut.appareil !== "string" || !limites || typeof brut.emis !== "string" || typeof brut.expire !== "string") return { ok: false, raison: "jeton de forfait incomplet" };
  const expire = Date.parse(brut.expire);
  if (!Number.isFinite(expire) || expire <= maintenant.getTime()) return { ok: false, raison: "jeton de forfait expiré : reconnectez l'app" };
  return { ok: true, contenu: { v: 1, compte: brut.compte, appareil: brut.appareil, limites, emis: brut.emis, expire: brut.expire } };
}

/** Signature Ed25519 d'un texte (preuve de possession de la clé d'un appareil). */
export async function signerTexte(texte: string, clePrivee: string): Promise<string> {
  const cle = await crypto.subtle.importKey("pkcs8", tampon(deB64url(clePrivee)), ALGO, false, ["sign"]);
  return versB64url(new Uint8Array(await crypto.subtle.sign(ALGO, cle, tampon(new TextEncoder().encode(texte)))));
}
export async function verifierTexte(texte: string, signature: string, clePublique: string): Promise<boolean> {
  try {
    const cle = await crypto.subtle.importKey("raw", tampon(deB64url(clePublique)), ALGO, false, ["verify"]);
    return await crypto.subtle.verify(ALGO, cle, tampon(deB64url(signature)), tampon(new TextEncoder().encode(texte)));
  } catch { return false; }
}
