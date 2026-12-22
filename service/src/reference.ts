// Film de référence par lien, par le service (lot W8, décision W-6). Session obligatoire.
//   POST /v1/reference                  {url, idempotence} → {id, fichier, taille, duree, secondes, credits}
//        Le lien est téléchargé par yt-dlp dans un conteneur Cloudflare (service/conteneur/, src/conteneur.ts) : 720p au
//        plus, 3 minutes et 150 Mo au plus, sans cookie de compte. La vidéo va en R2 (ETUDES, reference/<compte>/<id>/, 24 h) ;
//        le studio web la copie ensuite dans le projet (OPFS) puis en tire la fiche de style (src/web/reference-web.ts).
//        Pas de ligne dans la grille des crédits (provisoire) : 0 crédit, mais l'appel est au grand livre avec son coût
//        estimé (temps de conteneur au prix public), limite par compte et par heure, plafond de dépense du jour,
//        rejeu par clé, remboursement sur échec (message classé : bloqué, privé, trop long, introuvable, autre).
//   GET  /v1/reference/<id>/reference.mp4   la vidéo (même compte)
// Le téléchargement vient de `telecharger` : le Durable Object de conteneur en production, un conteneur lancé à la main
// (REFERENCE_URL) ou un faux en local et dans les tests.
import { adresseEtudiable } from "../../src/etude/blocage";
import { adapterLien, classerEchec, DUREE_REFERENCE_MAX_S, messageEchec, sortieJournal, TAILLE_REFERENCE_MAX_MO, type ClasseEchec, type Echec } from "../../src/reference/echecs";
import { echec, json } from "./claude";
import { LIMITE_HEURE_REFERENCE, plafondJour, type Env } from "./config";
import { compteParId, expirer, libererCleEchouee, lireAppel, rembourser, reserver, terminer, type Appel, type Compte } from "./grand-livre";

export const ROUTE_REFERENCE = "reference";
export const MODELE_REFERENCE = "containers-basic";
export const FICHIER_REFERENCE = "reference.mp4";
export const DELAI_CONTENEUR_S = 200; // démarrage (quelques secondes) + téléchargement (170 s au plus côté conteneur)
// Containers, instance « basic » (1/4 de vCPU, 1 Gio, 4 Go de disque), prix publics lus le 15/12/2026
// (https://developers.cloudflare.com/containers/pricing/) au-delà des quotas de Workers Paid : 0,0000025 $ le Gio-seconde de
// mémoire, 0,000020 $ le vCPU-seconde actif (compté au pire : 1/4 de vCPU tout le temps), 0,00000007 $ le Go-seconde de
// disque, sortie 0,025 $ le Go (vers R2 aussi). Environ 0,0000078 $ la seconde.
export const PRIX_SECONDE_CONTENEUR = 2.5e-6 * 1 + 2e-5 * 0.25 + 7e-8 * 4;
export const PRIX_GO_SORTIE = 0.025;
export const coutConteneur = (secondes: number, octets = 0) => Math.round((secondes * PRIX_SECONDE_CONTENEUR + (octets / 1e9) * PRIX_GO_SORTIE) * 1e7) / 1e7;

const CLE = /^[A-Za-z0-9_-]{8,100}$/;
const cleObjet = (compte: string, id: string) => `reference/${compte}/${id}/${FICHIER_REFERENCE}`;

/** `arreter` : éteint le conteneur tout de suite (sinon il s'éteint seul après 20 s sans échange). */
export type Telechargement =
  | { ok: true; corps: ReadableStream<Uint8Array>; taille: number; duree: number; arreter?: () => Promise<void> }
  | { ok: false; echec: Echec; arreter?: () => Promise<void> };
export type Telecharger = (env: Env, url: string) => Promise<Telechargement>;

/** Lit la réponse du conteneur : la vidéo (200, longueur annoncée) ou l'échec de yt-dlp (422). */
async function lireReponseConteneur(r: Response): Promise<Telechargement> {
  if (r.status === 422) {
    const j = await r.json().catch(() => null) as { echec?: Partial<Echec> } | null;
    return { ok: false, echec: { sortie: String(j?.echec?.sortie ?? ""), code: Number(j?.echec?.code ?? 1), delai: !!j?.echec?.delai } };
  }
  const taille = Number(r.headers.get("content-length") ?? NaN);
  if (!r.ok || !r.body || !Number.isFinite(taille) || taille <= 0) {
    await r.body?.cancel().catch(() => {});
    throw new Error(`le conteneur a répondu ${r.status}`);
  }
  return { ok: true, corps: r.body, taille, duree: Number(r.headers.get("x-duree") ?? 0) };
}

/** Téléchargement par le conteneur : REFERENCE_URL (local), sinon le Durable Object de conteneur (production). */
export const telechargerParConteneur: Telecharger = async (env, url) => {
  const corps = JSON.stringify({ url });
  const signal = AbortSignal.timeout(DELAI_CONTENEUR_S * 1000);
  if (env.REFERENCE_URL && env.ENV === "local") {
    return lireReponseConteneur(await fetch(`${env.REFERENCE_URL.replace(/\/$/, "")}/telecharger`, { method: "POST", body: corps, signal }));
  }
  if (!env.REFERENCE) throw new Error("conteneur absent");
  // Un conteneur par téléchargement : nom tiré au hasard, arrêté dès que le fichier est en R2 (voir routeReference).
  const stub = env.REFERENCE.getByName(`reference-${crypto.randomUUID()}`) as unknown as { fetch(r: Request): Promise<Response>; arreter(): Promise<void> };
  const t = await lireReponseConteneur(await stub.fetch(new Request("http://container/telecharger", { method: "POST", body: corps, signal })));
  return { ...t, arreter: () => stub.arreter().catch(() => {}) };
};

const STATUT: Record<ClasseEchec, number> = { bloque: 422, prive: 422, "trop-long": 413, introuvable: 422, autre: 502 };

function reponseRejouee(a: Appel, solde: number): Response {
  return json({ ...JSON.parse(a.reponse ?? "{}"), rejoue: true, credits: { debites: a.credits, solde } });
}

export async function routeReference(env: Env, compte: Compte, corps: unknown, telecharger: Telecharger = telechargerParConteneur): Promise<Response> {
  const c = (corps ?? {}) as { url?: unknown; idempotence?: unknown };
  if (!env.ETUDES) return echec(503, "configuration", "Le film de référence par lien n'est pas branché sur ce service (stockage absent).");
  let url: URL;
  try { url = adresseEtudiable(String(c.url ?? ""), env.ENV === "local"); } catch (e) { return echec(400, "adresse", (e as Error).message); }
  if (!CLE.test(String(c.idempotence ?? ""))) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  const cle = String(c.idempotence);

  await expirer(env.DB, compte.id);
  const deja = await lireAppel(env.DB, compte.id, cle);
  if (deja?.etat === "en_cours") return echec(409, "en-cours", "ce téléchargement est déjà en cours");
  if (deja?.etat === "fait") return reponseRejouee(deja, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
  if (deja?.etat === "echec") await libererCleEchouee(env.DB, compte.id, cle);

  const res = await reserver(env.DB, compte.id, cle, ROUTE_REFERENCE, 0, {
    coutReserve: coutConteneur(DELAI_CONTENEUR_S, TAILLE_REFERENCE_MAX_MO * 1048576), plafondJour: plafondJour(env), limiteHeure: LIMITE_HEURE_REFERENCE,
  });
  if (res.etat === "rejoue") {
    if (res.appel.etat === "fait") return reponseRejouee(res.appel, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
    return echec(409, "en-cours", "ce téléchargement vient d'échouer dans un autre envoi : relancez-le");
  }
  if (res.etat === "en_cours") return echec(409, "en-cours", "ce téléchargement est déjà en cours");
  if (res.etat === "limite-heure") return echec(429, "trop-de-demandes", `Trop de téléchargements de vidéos de référence (${LIMITE_HEURE_REFERENCE} par heure) : réessayez dans une heure.`);
  if (res.etat === "plafond-jour") return echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Aucun crédit n'a été débité. Réessayez demain.`);
  if (res.etat !== "reserve") return echec(503, "indisponible", "téléchargement refusé pour l'instant, réessayez");

  const debut = Date.now();
  const secondes = () => Math.round((Date.now() - debut) / 100) / 10;
  const echoue = async (statut: number, code: string, message: string, cout: number, sortie = ""): Promise<Response> => {
    const detail = sortie ? ` | yt-dlp : ${sortieJournal(sortie)}` : "";
    const { solde } = await rembourser(env.DB, compte.id, cle, `${code} : ${message.slice(0, 300)}${detail}`, cout);
    return echec(statut, code, `${message} Aucun crédit débité (solde : ${solde}).`);
  };
  try {
    const t = await telecharger(env, adapterLien(url.href));
    if (!t.ok) {
      await t.arreter?.();
      const classe = classerEchec(t.echec);
      return await echoue(STATUT[classe], classe, messageEchec(classe, url.hostname), coutConteneur(secondes()), t.echec.sortie);
    }
    if (t.taille > TAILLE_REFERENCE_MAX_MO * 1048576 || t.duree > DUREE_REFERENCE_MAX_S + 5) {
      await t.corps.cancel().catch(() => {});
      await t.arreter?.();
      return await echoue(413, "trop-long", messageEchec("trop-long", url.hostname), coutConteneur(secondes()));
    }
    // R2 veut une longueur connue pour un flux (FixedLengthStream, propre à Workers) : celle du conteneur ; une longueur
    // qui ment fait échouer l'écriture.
    let flux = t.corps;
    let copie: Promise<void> = Promise.resolve();
    if (typeof FixedLengthStream !== "undefined") {
      const f = new FixedLengthStream(t.taille);
      copie = t.corps.pipeTo(f.writable);
      flux = f.readable;
    }
    await env.ETUDES.put(cleObjet(compte.id, cle), flux, { httpMetadata: { contentType: "video/mp4" } });
    await copie;
    await t.arreter?.();
    const duree = secondes();
    const reponse = { id: cle, fichier: FICHIER_REFERENCE, taille: t.taille, duree: t.duree, secondes: duree };
    if (!(await terminer(env.DB, compte.id, cle, { modele: MODELE_REFERENCE, jetons: { entree: 0, sortie: 0 }, cout: coutConteneur(duree, t.taille), reponse: JSON.stringify(reponse) }))) {
      await env.ETUDES.delete(cleObjet(compte.id, cle)).catch(() => {});
      return echec(504, "expire", "Le téléchargement est arrivé après l'expiration de l'appel. Aucun crédit n'a été débité ; relancez-le.");
    }
    return json({ ...reponse, credits: { debites: 0, solde: res.solde } });
  } catch (e) {
    await env.ETUDES.delete(cleObjet(compte.id, cle)).catch(() => {});
    const delai = (e as Error)?.name === "TimeoutError";
    return await echoue(delai ? 504 : 502, delai ? "lent" : "reference",
      delai ? `Le téléchargement depuis ${url.hostname} a dépassé ${DELAI_CONTENEUR_S} s : réessayez, ou importez le fichier de la vidéo.`
        : `Le service de téléchargement des vidéos n'a pas répondu (${String((e as Error)?.message ?? e).slice(0, 150)}) : réessayez dans un instant, ou importez le fichier de la vidéo.`,
      coutConteneur(secondes()));
  }
}

/** La vidéo d'un téléchargement du compte, pour la copie dans le projet (OPFS). */
export async function routeFichierReference(env: Env, compte: Compte, id: string, fichier: string): Promise<Response> {
  if (!env.ETUDES) return echec(503, "configuration", "Le film de référence par lien n'est pas branché sur ce service (stockage absent).");
  if (!CLE.test(id) || fichier !== FICHIER_REFERENCE) return echec(400, "requete", "fichier de référence invalide");
  const o = await env.ETUDES.get(cleObjet(compte.id, id));
  if (!o) return echec(404, "introuvable", "vidéo de référence introuvable (gardée 24 h) : relancez le téléchargement");
  return new Response(o.body, { headers: { "content-type": "video/mp4", "content-length": String(o.size), "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
