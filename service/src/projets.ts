// Sauvegarde des projets web en R2 (lot W3, décision W-3, plan 11.6). Clés : projets/<compte>/<projet>/<chemin>,
// empreinte SHA-256 en métadonnée (vérifiée à l'écriture). Un projet supprimé est marqué (supprimes/<compte>/<projet>)
// et purgé par la tâche planifiée 30 jours plus tard ; recréé sous le même nom avant, l'ancienne sauvegarde part tout
// de suite. Routes (session obligatoire) :
//   GET    /v1/projets                          {projets}
//   GET    /v1/projets/:p/manifeste             {fichiers: {chemin: {empreinte, taille}}}
//   PUT    /v1/projets/:p/fichiers/<chemin>     corps = fichier, en-tête x-empreinte
//   GET    /v1/projets/:p/fichiers/<chemin>     le fichier
//   DELETE /v1/projets/:p/fichiers/<chemin>
//   DELETE /v1/projets/:p                       marqué supprimé, purgé après 30 jours
import { verifierChemin, verifierProjet } from "../../src/stockage/stockage";
import { echec, json } from "./claude";
import { placeSauvegarde, type Env } from "./config";
import { forfaitDuCompte } from "./forfaits";

export const PURGE_JOURS = 30;

// Studio web servi depuis une autre origine que le service (CORS) : STUDIO_ORIGINES, séparées par des virgules.
export function corsProjets(env: Env, req: Request): Record<string, string> {
  const origine = req.headers.get("origin") ?? "";
  const permises = env.STUDIO_ORIGINES?.split(",").map((o) => o.trim()).filter(Boolean) ?? [];
  if (!origine || !permises.includes(origine)) return {};
  return {
    "access-control-allow-origin": origine, "access-control-allow-methods": "GET, PUT, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, x-empreinte, x-appareil, x-appareil-date, x-appareil-preuve", "access-control-expose-headers": "x-empreinte",
    "access-control-max-age": "86400", vary: "origin",
  };
}
export const FICHIER_MAX_MO = 95; // sous les 100 Mo d'un corps de requête Workers
// Place par compte selon le forfait (grille, lot 1.1, PROVISOIRE) ; PLACE_MAX_COMPTE_MO la remplace pour tous (essais).
export const placeMaxCompte = (env: Env, forfait: string) => placeSauvegarde(env, forfait);
import { fichierAvecCle } from "../../src/claude/garde-cle";

const prefixe = (compte: string, projet?: string) => `projets/${compte}/${projet ? `${projet}/` : ""}`;
const marque = (compte: string, projet: string) => `supprimes/${compte}/${projet}`;

async function* objets(b: R2Bucket, prefix: string, metadonnees = false) {
  let cursor: string | undefined;
  do {
    const l = await b.list({ prefix, cursor, ...(metadonnees ? { include: ["customMetadata" as const] } : {}) });
    for (const o of l.objects) yield o;
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
}

async function vider(b: R2Bucket, prefix: string): Promise<{ n: number; octets: number }> {
  let n = 0, octets = 0;
  let lot: string[] = [];
  for await (const o of objets(b, prefix)) {
    octets += o.size;
    lot.push(o.key);
    if (lot.length === 1000) { await b.delete(lot); n += lot.length; lot = []; }
  }
  if (lot.length) { await b.delete(lot); n += lot.length; }
  return { n, octets };
}

// Place du compte (tables place_sauvegarde et fichiers_sauvegarde, migrations 0004 et 0005), exacte : `poserTaille`
// donne au fichier `cle` sa nouvelle taille et change la place de la différence avec la taille enregistrée, lue dans la
// même transaction (batch D1) ; deux envois simultanés du même fichier comptent une fois. Avec `max`, refusé si la place
// dépasserait `max` (une baisse passe toujours). Rend vrai si la place a été posée.
const DIFFERENCE = "(?3 - COALESCE((SELECT taille FROM fichiers_sauvegarde WHERE compte = ?1 AND cle = ?2), 0))";
export async function poserTaille(db: D1Database, compte: string, cle: string, taille: number, max: number | null): Promise<boolean> {
  const r = await db.batch([
    db.prepare("INSERT INTO place_sauvegarde (compte, octets) VALUES (?1, 0) ON CONFLICT(compte) DO NOTHING").bind(compte),
    db.prepare(`UPDATE place_sauvegarde SET octets = MAX(0, octets + ${DIFFERENCE}) WHERE compte = ?1 AND (?4 IS NULL OR ${DIFFERENCE} <= 0 OR octets + ${DIFFERENCE} <= ?4)`)
      .bind(compte, cle, taille, max),
    taille > 0
      ? db.prepare("INSERT INTO fichiers_sauvegarde (compte, cle, taille) SELECT ?1, ?2, ?3 WHERE changes() = 1 ON CONFLICT(compte, cle) DO UPDATE SET taille = excluded.taille").bind(compte, cle, taille)
      : db.prepare("DELETE FROM fichiers_sauvegarde WHERE compte = ?1 AND cle = ?2 AND changes() = 1").bind(compte, cle),
  ]);
  return r[1].meta.changes === 1;
}

// Projet purgé (ou recréé) : sa place rendue, ses tailles oubliées, dans une transaction.
async function oublierProjet(db: D1Database, compte: string, projet: string) {
  const p = `${projet}/`;
  await db.batch([
    db.prepare("UPDATE place_sauvegarde SET octets = MAX(0, octets - (SELECT COALESCE(SUM(taille), 0) FROM fichiers_sauvegarde WHERE compte = ?1 AND substr(cle, 1, length(?2)) = ?2)) WHERE compte = ?1").bind(compte, p),
    db.prepare("DELETE FROM fichiers_sauvegarde WHERE compte = ?1 AND substr(cle, 1, length(?2)) = ?2").bind(compte, p),
  ]);
}

async function sha256(d: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", d))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function routeProjets(env: Env, req: Request, compte: string, chemin: string): Promise<Response | null> {
  const m = /^\/v1\/projets(?:\/([^/]+)(?:\/(manifeste|fichiers\/(.+)))?)?$/.exec(chemin);
  if (!m) return null;
  const b = env.SAUVEGARDES;
  if (!b) return echec(503, "sauvegarde", "sauvegarde indisponible (R2 non branché)");
  if (!m[1]) {
    if (req.method !== "GET") return echec(405, "methode", "méthode refusée");
    const projets = new Set<string>();
    const supprimes = new Set<string>();
    for await (const o of objets(b, `supprimes/${compte}/`)) supprimes.add(o.key.split("/")[2]);
    for await (const o of objets(b, prefixe(compte))) { const p = o.key.split("/")[2]; if (!supprimes.has(p)) projets.add(p); }
    return json({ projets: [...projets].sort() });
  }
  let projet: string, fichier: string | undefined;
  try {
    projet = verifierProjet(decodeURIComponent(m[1]));
    fichier = m[3] !== undefined ? verifierChemin(m[3].split("/").map(decodeURIComponent).join("/")) : undefined;
  } catch (e) { return echec(400, "chemin", (e as Error).message); }
  const supprime = await b.head(marque(compte, projet));

  if (m[2] === "manifeste") {
    if (req.method !== "GET") return echec(405, "methode", "méthode refusée");
    const fichiers: Record<string, { empreinte: string; taille: number }> = {};
    if (!supprime) for await (const o of objets(b, prefixe(compte, projet), true)) fichiers[o.key.slice(prefixe(compte, projet).length)] = { empreinte: o.customMetadata?.empreinte ?? "", taille: o.size };
    return json({ fichiers });
  }
  if (fichier === undefined) {
    if (req.method !== "DELETE") return echec(405, "methode", "méthode refusée");
    await b.put(marque(compte, projet), "", { customMetadata: { date: new Date().toISOString() } });
    return json({ ok: true, purge: `sous ${PURGE_JOURS} jours` });
  }
  const cle = prefixe(compte, projet) + fichier;
  if (req.method === "GET") {
    const o = supprime ? null : await b.get(cle);
    if (!o) return echec(404, "fichier", "fichier absent de la sauvegarde");
    return new Response(o.body, { headers: { "content-type": "application/octet-stream", "x-empreinte": o.customMetadata?.empreinte ?? "" } });
  }
  if (req.method === "DELETE") {
    await b.delete(cle);
    await poserTaille(env.DB, compte, `${projet}/${fichier}`, 0, null);
    return json({ ok: true });
  }
  if (req.method !== "PUT") return echec(405, "methode", "méthode refusée");
  const annonce = req.headers.get("x-empreinte") ?? "";
  if (!/^[0-9a-f]{64}$/.test(annonce)) return echec(400, "empreinte", "en-tête x-empreinte manquant (SHA-256 en hexadécimal)");
  if (Number(req.headers.get("content-length") ?? 0) > FICHIER_MAX_MO * 1024 * 1024) return echec(413, "taille", `fichier de plus de ${FICHIER_MAX_MO} Mo`);
  const corps = await req.arrayBuffer();
  if (corps.byteLength > FICHIER_MAX_MO * 1024 * 1024) return echec(413, "taille", `fichier de plus de ${FICHIER_MAX_MO} Mo`);
  if ((await sha256(corps)) !== annonce) return echec(400, "empreinte", "le fichier reçu ne correspond pas à son empreinte");
  // Jamais de clé Anthropic gardée par le service (plan 11.5) : un fichier texte qui en contient une est refusé.
  if (await fichierAvecCle(fichier, corps)) return echec(400, "cle-anthropic", `« ${fichier} » contient une clé API Anthropic : le service ne la garde pas. Retirez-la du projet.`);
  // Projet recréé sous le nom d'un projet supprimé : l'ancienne sauvegarde part maintenant.
  if (supprime) { await vider(b, prefixe(compte, projet)); await b.delete(marque(compte, projet)); await oublierProjet(env.DB, compte, projet); }
  // Place posée avant l'écriture (différence exacte avec la taille enregistrée) ; si l'écriture échoue, la taille
  // reprend celle de l'objet resté dans R2.
  const place = placeMaxCompte(env, (await forfaitDuCompte(env.DB, compte)).forfait);
  if (!(await poserTaille(env.DB, compte, `${projet}/${fichier}`, corps.byteLength, place))) {
    return echec(413, "place", `place de sauvegarde du compte dépassée (${Math.round(place / 1024 / 1024)} Mo)`);
  }
  try {
    await b.put(cle, corps, { customMetadata: { empreinte: annonce } });
  } catch (e) {
    await poserTaille(env.DB, compte, `${projet}/${fichier}`, (await b.head(cle))?.size ?? 0, null);
    throw e;
  }
  return json({ ok: true, taille: corps.byteLength });
}

// Tâche planifiée : projets supprimés depuis plus de 30 jours purgés de R2. Rend le nombre d'objets supprimés.
export async function purgerProjets(env: Env, maintenant = new Date()): Promise<number> {
  const b = env.SAUVEGARDES;
  if (!b) return 0;
  const limite = maintenant.getTime() - PURGE_JOURS * 86_400_000;
  let n = 0;
  for await (const o of objets(b, "supprimes/", true)) {
    const date = Date.parse(o.customMetadata?.date ?? "") || o.uploaded.getTime();
    if (date > limite) continue;
    const [, compte, projet] = o.key.split("/");
    n += (await vider(b, prefixe(compte, projet))).n;
    await oublierProjet(env.DB, compte, projet);
    await b.delete(o.key);
  }
  return n;
}
