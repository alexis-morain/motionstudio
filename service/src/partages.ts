// Partage par R2 (lot 1.5, décision 14 du 8/12) : le client envoie volontairement un film rendu (lien de partage,
// 90 jours) ou un dossier de travail (zip, 30 jours, jamais public). Objets dans le compartiment PARTAGES :
//   rendus/<id>/film.mp4        dossiers/<id>/dossier.zip
// Le préfixe porte la durée : les règles de cycle de vie de R2 (service/README.md) suppriment au plus tard 91 et
// 31 jours après l'envoi, en filet sous la purge du Worker (tâche planifiée), qui suit les dates de la table envois
// (migration 0007) et retire aussitôt ce que le client a retiré. Identifiant : 16 octets tirés au hasard (le lien ne
// se devine pas). Routes :
//   POST   /v1/partages?type=rendu|dossier&titre=…   (session)  corps = fichier, en-tête x-empreinte (SHA-256)
//   GET    /v1/partages                              (session)  {envois}
//   GET    /v1/partages/:id/fichier                  (session)  le fichier, à son propriétaire
//   DELETE /v1/partages/:id                          (session)  retiré tout de suite
//   GET    /p/:id                                    (public)   page de lecture d'un rendu
//   GET    /p/:id/film.mp4                           (public)   le film, lecture par plages (Range)
import { echec, json } from "./claude";
import { DUREE_DOSSIER_JOURS, DUREE_PARTAGE_JOURS, PARTAGES_ACTIFS_DEFAUT, PARTAGES_ACTIFS_MAX, placePartages, type Env } from "./config";
import { forfaitDuCompte } from "./forfaits";
import { FICHIER_MAX_MO } from "./projets";

export type TypeEnvoi = "rendu" | "dossier";
type Envoi = { id: string; compte: string; type: TypeEnvoi; titre: string; octets: number; empreinte: string; filigrane: number; cree: string; expire: string; retire: string | null; purge: string | null };

export const cleObjet = (type: TypeEnvoi, id: string) => (type === "rendu" ? `rendus/${id}/film.mp4` : `dossiers/${id}/dossier.zip`);
const DUREE: Record<TypeEnvoi, number> = { rendu: DUREE_PARTAGE_JOURS, dossier: DUREE_DOSSIER_JOURS };
const ID = /^[A-Za-z0-9_-]{22}$/;
const idNeuf = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const urlPage = (env: Env, req: Request, id: string) => `${(env.URL_PARTAGE ?? new URL(req.url).origin).replace(/\/$/, "")}/p/${id}`;

async function sha256(d: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", d))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
// Type reconnu à ses premiers octets : boîte « ftyp » d'un MP4, en-tête local d'un zip.
const estMp4 = (o: Uint8Array) => o.length > 12 && String.fromCharCode(...o.slice(4, 8)) === "ftyp";
const estZip = (o: Uint8Array) => o.length > 4 && o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04;

const actif = (e: Envoi, maintenant: number) => !e.retire && !e.purge && Date.parse(e.expire) > maintenant;
const vue = (env: Env, req: Request, e: Envoi) => ({ id: e.id, type: e.type, titre: e.titre, octets: e.octets, cree: e.cree, expire: e.expire, url: e.type === "rendu" ? urlPage(env, req, e.id) : null });

export async function routePartages(env: Env, req: Request, compte: string, chemin: string): Promise<Response | null> {
  const m = /^\/v1\/partages(?:\/([A-Za-z0-9_-]+)(\/fichier)?)?$/.exec(chemin);
  if (!m) return null;
  const b = env.PARTAGES;
  if (!b) return echec(503, "partage", "partage indisponible (R2 non branché)");
  const maintenant = Date.now();
  if (!m[1]) {
    if (req.method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM envois WHERE compte = ?1 AND retire IS NULL AND purge IS NULL AND expire > ?2 ORDER BY cree").bind(compte, new Date(maintenant).toISOString()).all<Envoi>();
      return json({ envois: results.map((e) => vue(env, req, e)) });
    }
    if (req.method !== "POST") return echec(405, "methode", "méthode refusée");
    return envoyer(env, req, compte, b, maintenant);
  }
  const e = await env.DB.prepare("SELECT * FROM envois WHERE id = ?1 AND compte = ?2").bind(m[1], compte).first<Envoi>();
  if (!e || !actif(e, maintenant)) return echec(404, "partage", "envoi introuvable (retiré, expiré ou à un autre compte)");
  if (m[2]) {
    if (req.method !== "GET") return echec(405, "methode", "méthode refusée");
    const o = await b.get(cleObjet(e.type, e.id));
    if (!o) return echec(404, "partage", "envoi introuvable");
    return new Response(o.body, { headers: { "content-type": e.type === "rendu" ? "video/mp4" : "application/zip", "content-length": String(o.size) } });
  }
  if (req.method !== "DELETE") return echec(405, "methode", "méthode refusée");
  // Retrait pris par une seule demande (deux DELETE simultanés : un seul passe), place rendue dans la même transaction.
  if (!(await liberer(env.DB, e.id, compte, e.octets, new Date().toISOString(), true))) return echec(404, "partage", "envoi introuvable (déjà retiré)");
  await b.delete(cleObjet(e.type, e.id));
  return json({ ok: true });
}

// Place des envois du compte (table place_partages) : ajoute `delta` octets seulement si le total reste sous `max`, en
// une instruction (deux envois simultanés ne dépassent pas ensemble) ; un delta négatif passe toujours.
async function reserverPlace(db: D1Database, compte: string, delta: number, max: number): Promise<boolean> {
  await db.prepare("INSERT INTO place_partages (compte, octets) VALUES (?1, 0) ON CONFLICT(compte) DO NOTHING").bind(compte).run();
  const r = await db.prepare("UPDATE place_partages SET octets = MAX(0, octets + ?2) WHERE compte = ?1 AND (?2 <= 0 OR octets + ?2 <= ?3)").bind(compte, delta, max).run();
  return r.meta.changes === 1;
}
const rendrePlace = (db: D1Database, compte: string, octets: number) => (octets > 0 ? reserverPlace(db, compte, -octets, 0) : Promise.resolve(true));

// Marque l'envoi retiré (ou purgé) et rend sa place, en une transaction : la seconde instruction ne rend la place que
// si la première a pris la ligne (changes() = 1). Faux si l'envoi était déjà retiré ou purgé.
async function liberer(db: D1Database, id: string, compte: string, octets: number, date: string, retrait: boolean): Promise<boolean> {
  const [pris] = await db.batch([
    retrait ? db.prepare("UPDATE envois SET retire = ?2, purge = ?2 WHERE id = ?1 AND retire IS NULL AND purge IS NULL").bind(id, date)
      : db.prepare("UPDATE envois SET purge = ?2 WHERE id = ?1 AND purge IS NULL").bind(id, date),
    db.prepare("UPDATE place_partages SET octets = MAX(0, octets - ?2) WHERE compte = ?1 AND changes() = 1").bind(compte, octets),
  ]);
  return pris.meta.changes === 1;
}

class RefusCorps extends Error { constructor(readonly statut: number, readonly code: string, message: string) { super(message); } }

// Les premiers octets (16 au moins, ou le corps entier s'il est plus court) et le lecteur du reste.
async function tete(lecteur: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array> {
  let t = new Uint8Array(0);
  while (t.length < 16) {
    const { done, value } = await lecteur.read();
    if (done) break;
    const n = new Uint8Array(t.length + value.length);
    n.set(t); n.set(value, t.length);
    t = n;
  }
  return t;
}

/**
 * Corps de l'envoi vers R2, lu en flux et borné par `content-length` (exigé). Dans un Worker : le flux passe par un
 * FixedLengthStream (refus si le corps n'a pas exactement la longueur annoncée) jusqu'à R2, qui vérifie lui-même
 * l'empreinte SHA-256 : rien n'est gardé en mémoire. Ailleurs (tests sous Bun) : lu dans un tampon de la longueur
 * annoncée, jamais plus, empreinte vérifiée ici.
 */
async function ecrireCorps(b: R2Bucket, cle: string, req: Request, longueur: number, annonce: string, verifierTete: (t: Uint8Array) => void, contentType: string, meta: Record<string, string>) {
  if (!req.body) throw new RefusCorps(400, "corps", "corps vide");
  const lecteur = req.body.getReader();
  const debut = await tete(lecteur);
  verifierTete(debut);
  if (debut.length > longueur) { await lecteur.cancel(); throw new RefusCorps(400, "longueur", "corps plus long que la longueur annoncée"); }
  const Fixe = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
  if (Fixe) {
    const { readable, writable } = new Fixe(longueur);
    const w = writable.getWriter();
    const copie = (async () => {
      await w.write(debut);
      for (;;) { const { done, value } = await lecteur.read(); if (done) break; await w.write(value); }
      await w.close();
    })().catch(async (e) => { await w.abort(e).catch(() => {}); throw e; });
    try {
      await Promise.all([b.put(cle, readable, { sha256: annonce, httpMetadata: { contentType }, customMetadata: meta }), copie]);
    } catch (e) {
      throw new RefusCorps(400, "corps", `envoi refusé : longueur ou empreinte différente de l'annonce (${String((e as Error).message).slice(0, 120)})`);
    }
    return;
  }
  const tampon = new Uint8Array(longueur);
  tampon.set(debut);
  let k = debut.length;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    if (k + value.length > longueur) { await lecteur.cancel(); throw new RefusCorps(400, "longueur", "corps plus long que la longueur annoncée"); }
    tampon.set(value, k);
    k += value.length;
  }
  if (k !== longueur) throw new RefusCorps(400, "longueur", "corps plus court que la longueur annoncée");
  if ((await sha256(tampon.buffer)) !== annonce) throw new RefusCorps(400, "empreinte", "le fichier reçu ne correspond pas à son empreinte");
  await b.put(cle, tampon, { httpMetadata: { contentType }, customMetadata: meta });
}

async function envoyer(env: Env, req: Request, compte: string, b: R2Bucket, maintenant: number): Promise<Response> {
  const u = new URL(req.url);
  const type = u.searchParams.get("type");
  if (type !== "rendu" && type !== "dossier") return echec(400, "type", "type d'envoi : rendu ou dossier");
  const titre = (u.searchParams.get("titre") ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
  const annonce = req.headers.get("x-empreinte") ?? "";
  if (!/^[0-9a-f]{64}$/.test(annonce)) return echec(400, "empreinte", "en-tête x-empreinte manquant (SHA-256 en hexadécimal)");
  const brut = req.headers.get("content-length");
  const longueur = Number(brut);
  if (!brut || !Number.isInteger(longueur) || longueur <= 0) return echec(411, "longueur", "en-tête content-length exigé");
  if (longueur > FICHIER_MAX_MO * 1024 * 1024) return echec(413, "taille", `fichier de plus de ${FICHIER_MAX_MO} Mo`);
  const forfait = (await forfaitDuCompte(env.DB, compte)).forfait;
  const id = idNeuf();
  const cree = new Date(maintenant).toISOString();
  const expire = new Date(maintenant + DUREE[type] * 86_400_000).toISOString();
  // Place totale du compte (rendus et dossiers), puis nombre de liens actifs : réservés avant l'écriture, rendus si
  // elle échoue.
  const place = placePartages(env, forfait);
  if (!(await reserverPlace(env.DB, compte, longueur, place))) {
    return echec(413, "place", `place des partages du compte dépassée (${Math.round(place / 1024 / 1024)} Mo avec ce forfait) : retirez un envoi ou changez de forfait.`);
  }
  const max = type === "rendu" ? (PARTAGES_ACTIFS_MAX[forfait] ?? PARTAGES_ACTIFS_DEFAUT) : Number.MAX_SAFE_INTEGER;
  const r = await env.DB.prepare(`INSERT INTO envois (id, compte, type, titre, octets, empreinte, filigrane, cree, expire)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
    WHERE (SELECT COUNT(*) FROM envois WHERE compte = ?2 AND type = ?3 AND retire IS NULL AND purge IS NULL AND expire > ?8) < ?10`)
    .bind(id, compte, type, titre, longueur, annonce, forfait === "decouverte" ? 1 : 0, cree, expire, max).run();
  if (r.meta.changes !== 1) {
    await rendrePlace(env.DB, compte, longueur);
    return echec(403, "forfait", `${max} partages actifs au plus avec ce forfait : retirez-en un ou changez de forfait.`);
  }
  const verifierTete = (t: Uint8Array) => {
    if (type === "rendu" && !estMp4(t)) throw new RefusCorps(415, "format", "un film partagé est un MP4");
    if (type === "dossier" && !estZip(t)) throw new RefusCorps(415, "format", "un dossier de travail s'envoie en zip (export du projet)");
  };
  try {
    await ecrireCorps(b, cleObjet(type, id), req, longueur, annonce, verifierTete, type === "rendu" ? "video/mp4" : "application/zip", { compte, empreinte: annonce });
  } catch (e) {
    await env.DB.prepare("DELETE FROM envois WHERE id = ?1").bind(id).run();
    await rendrePlace(env.DB, compte, longueur);
    await b.delete(cleObjet(type, id)).catch(() => {});
    if (e instanceof RefusCorps) return echec(e.statut, e.code, e.message);
    throw e;
  }
  return json({ id, type, titre, octets: longueur, cree, expire, url: type === "rendu" ? urlPage(env, req, id) : null });
}

// --- Page publique -----------------------------------------------------------------------------------------------

const echapper = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const TEXTES = {
  fr: { expire: "Ce lien a expiré", expireTexte: "Les films partagés restent 90 jours. Demandez un nouveau lien à la personne qui vous l'a envoyé.", introuvable: "Lien introuvable", introuvableTexte: "Ce film a été retiré ou le lien est incomplet.", fait: "Fait avec", jusqua: "Disponible jusqu'au" },
  en: { expire: "This link has expired", expireTexte: "Shared videos stay online for 90 days. Ask the sender for a new link.", introuvable: "Link not found", introuvableTexte: "This video was removed or the link is incomplete.", fait: "Made with", jusqua: "Available until" },
};
const langue = (req: Request): keyof typeof TEXTES => (/^\s*fr\b/i.test(req.headers.get("accept-language") ?? "fr") ? "fr" : "en");
const CSP_PAGE = "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const ENTETES_PAGE = { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP_PAGE, "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "cache-control": "private, max-age=60" };

function page(l: keyof typeof TEXTES, titre: string, corps: string, statut: number): Response {
  return new Response(`<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${echapper(titre)}</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f5f3;color:#1d1d1f;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:min(960px,100% - 32px);padding:32px 0}h1{font-size:1.25rem;font-weight:600;margin:0 0 12px}p{margin:8px 0;color:#55555a}
video{display:block;width:100%;max-height:80vh;background:#000;border-radius:12px}.pied{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:.875rem}
.marque{font-weight:600;color:#1d1d1f}.marque::before{content:"";display:inline-block;width:.5em;height:.5em;border-radius:50%;background:#ff5b2e;margin-right:.4em;vertical-align:.1em}
</style></head><body><main>${corps}</main></body></html>`, { status: statut, headers: ENTETES_PAGE });
}

export async function routePublique(env: Env, req: Request, chemin: string): Promise<Response | null> {
  const m = /^\/p\/([^/]+)(\/film\.mp4)?$/.exec(chemin);
  if (!m) return null;
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("méthode refusée", { status: 405 });
  const l = langue(req);
  const t = TEXTES[l];
  const e = ID.test(m[1]) ? await env.DB.prepare("SELECT * FROM envois WHERE id = ?1 AND type = 'rendu'").bind(m[1]).first<Envoi>() : null;
  if (!e || e.retire) return m[2] ? new Response("introuvable", { status: 404 }) : page(l, t.introuvable, `<h1>${t.introuvable}</h1><p>${t.introuvableTexte}</p>`, 404);
  if (e.purge || Date.parse(e.expire) <= Date.now()) return m[2] ? new Response("expiré", { status: 410 }) : page(l, t.expire, `<h1>${t.expire}</h1><p>${t.expireTexte}</p>`, 410);
  const b = env.PARTAGES;
  if (!b) return new Response("partage indisponible", { status: 503 });
  if (m[2]) return servirFilm(b, req, cleObjet("rendu", e.id));
  const titre = e.titre || "Film";
  const date = new Intl.DateTimeFormat(l === "fr" ? "fr-FR" : "en-GB", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(e.expire));
  // Compte gratuit à l'envoi : la page porte la mention du produit, posée ici par le service (le client n'y touche pas).
  const mention = e.filigrane ? `<span class="marque">${t.fait} MotionStudio</span>` : "";
  return page(l, titre, `<h1>${echapper(titre)}</h1><video controls playsinline preload="metadata" src="/p/${e.id}/film.mp4"></video>
<p class="pied"><span>${t.jusqua} ${date}</span>${mention}</p>`, 200);
}

// Lecture par plages (un lecteur vidéo demande « Range: bytes=… » pour se placer dans le film).
async function servirFilm(b: R2Bucket, req: Request, cle: string): Promise<Response> {
  const plage = req.headers.get("range");
  const o = await b.get(cle, plage ? { range: req.headers } : undefined);
  if (!o || !("body" in o)) return new Response("introuvable", { status: 404 });
  const h = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", etag: o.httpEtag, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" });
  const r = o.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (plage && r) {
    const debut = r.suffix !== undefined ? o.size - r.suffix : r.offset ?? 0;
    const longueur = r.suffix !== undefined ? r.suffix : r.length ?? o.size - debut;
    h.set("content-range", `bytes ${debut}-${debut + longueur - 1}/${o.size}`);
    h.set("content-length", String(longueur));
    return new Response(req.method === "HEAD" ? null : o.body, { status: 206, headers: h });
  }
  h.set("content-length", String(o.size));
  return new Response(req.method === "HEAD" ? null : o.body, { headers: h });
}

// --- Purge (tâche planifiée) -------------------------------------------------------------------------------------

/** Envois expirés pas encore purgés : objets supprimés de R2, ligne marquée. Rend le nombre d'envois purgés. */
export async function purgerEnvois(env: Env, maintenant = new Date()): Promise<number> {
  const b = env.PARTAGES;
  if (!b) return 0;
  const { results } = await env.DB.prepare("SELECT id, type, compte, octets FROM envois WHERE purge IS NULL AND expire <= ?1 LIMIT 500").bind(maintenant.toISOString()).all<{ id: string; type: TypeEnvoi; compte: string; octets: number }>();
  if (!results.length) return 0;
  // Chaque envoi est pris par une seule purge (deux tâches simultanées : une seule le compte et rend sa place).
  const date = maintenant.toISOString();
  const pris: typeof results = [];
  for (const e of results) if (await liberer(env.DB, e.id, e.compte, e.octets, date, false)) pris.push(e);
  if (pris.length) await b.delete(pris.map((e) => cleObjet(e.type, e.id)));
  return pris.length;
}
