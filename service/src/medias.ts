// Médias générés par des fournisseurs directs (lot 0.5). Session obligatoire sur chaque route. Les clés restent dans
// le Worker (secrets GEMINI_API_KEY, REPLICATE_API_TOKEN) ; le client ne les voit jamais.
//   POST /v1/musique  {prompt, duree, idempotence}            Lyria par l'API Gemini (Interactions), 1 crédit
//        → {audio (base64), mime, texte (sections), modele, cout, credits}
//   POST /v1/images   {prompt, format, n (1 à 3), idempotence} Gemini Nano Banana 3, 1 crédit par 3 images
//        → {images: [{data, mime}], modele, cout, credits}
//   POST /v1/plans    {prompt, format, duree, idempotence}     Seedance 1 lite par Replicate, 2 crédits par 5 s
//        → 200 {etat: "fait", video, mime, …} si la prédiction finit dans l'attente, sinon 202 {etat: "en_cours", cle}
//   GET  /v1/plans/:cle                                         suivi : en cours, fait (vidéo) ou échec (crédits rendus)
// Grand livre comme Claude et les voix : réservation avant l'appel (plafonds vérifiés dans la même requête), débit
// confirmé, remboursement unique sur échec, rejeu par clé d'idempotence. Plafond du mois propre à chaque fournisseur
// (Gemini : musique et images ; Replicate : plans), hors plafond Anthropic ; plafond du jour du compte.
// Résultats gardés 24 h dans R2 (MEDIAS) pour le rejeu : une ligne de D1 ne tient pas 2 Mo. Sans R2, un rejeu est
// refusé (410) sans nouveau débit. Le plafond par film (musique 0,25 $, images 0,50 €) est tenu par le client sur
// couts.json (le service ne connaît pas les films) ; chaque appel permis par les bornes tient sous ces plafonds.
import {
  API_REVISION_GEMINI, corpsImage, corpsMusique, corpsPlan, coutImagesUsd, coutMusiqueUsd, coutPlanUsd, creditsImages,
  creditsMusique, creditsPlan, etatPrediction, lireInteraction, MODELE_IMAGE, MODELE_PLAN, validerImages, validerMusique, validerPlan,
} from "../../src/fournisseurs/medias-commun";
import { echec, json } from "./claude";
import { plafondGemini, plafondJour, plafondReplicate, type Env } from "./config";
import { compteParId, expirer, libererCleEchouee, lireAppel, noterEnCours, rembourser, reserver, terminer, type Appel, type Compte } from "./grand-livre";

export const ROUTES_GEMINI = ["musique", "images"] as const;
export const ROUTES_REPLICATE = ["plans"] as const;
export const TAILLE_MAX_DEMANDE_MEDIA = 16 * 1024; // un prompt de 2 000 caractères et quelques champs
export const VIDEO_MAX_MO = 50;
export const GARDE_RESULTATS_H = 24;
const CLE = /^[A-Za-z0-9_-]{8,100}$/;
// Replicate annule une prédiction restée sans fin avant que le grand livre ne l'expire (10 min).
const ANNULER_APRES = "9m";

const urlGemini = (env: Env) => (env.GEMINI_URL ?? "https://generativelanguage.googleapis.com").replace(/\/$/, "");
const urlReplicate = (env: Env) => (env.REPLICATE_URL ?? "https://api.replicate.com").replace(/\/$/, "");
const cleGemini = (env: Env) => env.GEMINI_API_KEY ?? (env.ENV === "local" ? "local-sans-cle" : "");
const jetonReplicate = (env: Env) => env.REPLICATE_API_TOKEN ?? (env.ENV === "local" ? "local-sans-cle" : "");

function base64(octets: ArrayBuffer): string {
  const u = new Uint8Array(octets);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

const cleR2 = (compte: string, cle: string) => `medias/${compte}/${cle}.json`;

async function garder(env: Env, compte: string, cle: string, reponse: object): Promise<void> {
  await env.MEDIAS?.put(cleR2(compte, cle), JSON.stringify(reponse), { customMetadata: { date: new Date().toISOString() } });
}

async function rejouer(env: Env, compte: Compte, a: Appel): Promise<Response> {
  const o = await env.MEDIAS?.get(cleR2(compte.id, a.cle));
  if (!o) return echec(410, "expire", "Ce média a déjà été livré et n'est plus gardé par le service. Aucun crédit n'a été débité à nouveau.");
  const r = JSON.parse(await o.text());
  return json({ ...r, rejoue: true, credits: { debites: a.credits, solde: (await compteParId(env.DB, compte.id))?.solde ?? compte.solde } });
}

/** Purge des résultats gardés plus de GARDE_RESULTATS_H heures (tâche planifiée). */
export async function purgerMedias(env: Env, maintenant = new Date()): Promise<number> {
  const b = env.MEDIAS;
  if (!b) return 0;
  const limite = maintenant.getTime() - GARDE_RESULTATS_H * 3600_000;
  let n = 0;
  let curseur: string | undefined;
  do {
    const l = await b.list({ prefix: "medias/", cursor: curseur });
    const vieux = l.objects.filter((o) => o.uploaded.getTime() < limite).map((o) => o.key);
    if (vieux.length) await b.delete(vieux);
    n += vieux.length;
    curseur = l.truncated ? l.cursor : undefined;
  } while (curseur);
  return n;
}

type Fournisseur = "gemini" | "replicate";
const NOMS: Record<Fournisseur, string> = { gemini: "Gemini", replicate: "Replicate" };

/** Avant l'appel : clé connue, rejeu ou nouvel essai, réservation. Rend une réponse si l'appel ne doit pas partir. */
async function preparerAppel(env: Env, compte: Compte, cle: string, route: string, credits: number, cout: number, fournisseur: Fournisseur): Promise<Response | { solde: number }> {
  await expirer(env.DB, compte.id);
  const deja = await lireAppel(env.DB, compte.id, cle);
  if (deja?.etat === "en_cours") return echec(409, "en-cours", "cette génération est déjà en cours");
  if (deja?.etat === "fait") return rejouer(env, compte, deja);
  if (deja?.etat === "echec") await libererCleEchouee(env.DB, compte.id, cle);
  const plafond = fournisseur === "gemini" ? plafondGemini(env) : plafondReplicate(env);
  const routes = fournisseur === "gemini" ? ROUTES_GEMINI : ROUTES_REPLICATE;
  const res = await reserver(env.DB, compte.id, cle, route, credits, { coutReserve: cout, plafondJour: plafondJour(env), plafondMois: plafond, routesMois: routes });
  if (res.etat === "rejoue") return res.appel.etat === "fait" ? rejouer(env, compte, res.appel) : echec(409, "en-cours", "cette génération vient d'échouer dans un autre envoi : relancez-la");
  if (res.etat === "en_cours") return echec(409, "en-cours", "cette génération est déjà en cours");
  if (res.etat === "plafond-organisation") {
    return echec(503, `plafond-${fournisseur}`, `Le service a atteint son plafond mensuel ${NOMS[fournisseur]} (${plafond} $). Aucun crédit n'a été débité. Réessayez le mois prochain.`);
  }
  if (res.etat === "plafond-jour") return echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Aucun crédit n'a été débité. Réessayez demain.`);
  if (res.etat === "insuffisant") return echec(402, "credits", `Crédits insuffisants : ${res.credits} nécessaires, ${res.solde} restants.`, { credits: res.credits, solde: res.solde });
  if (res.etat !== "reserve") return echec(409, "en-cours", "appel refusé, réessayez");
  return { solde: res.solde };
}

/** Fin réussie : coût réel noté, résultat gardé pour le rejeu, crédits débités confirmés. */
async function finir(env: Env, compte: Compte, cle: string, modele: string, cout: number, reponse: Record<string, unknown>, credits: number, solde: number): Promise<Response> {
  await garder(env, compte.id, cle, reponse);
  if (!(await terminer(env.DB, compte.id, cle, { modele, jetons: { entree: 0, sortie: 0 }, cout, reponse: JSON.stringify({ r2: cleR2(compte.id, cle) }) }))) {
    // Deux suivis simultanés d'un plan : l'autre a fini l'appel, son résultat (le même) est gardé et rejoué.
    const apres = await lireAppel(env.DB, compte.id, cle);
    if (apres?.etat === "fait") return rejouer(env, compte, apres);
    await env.MEDIAS?.delete(cleR2(compte.id, cle));
    return echec(504, "expire", "La génération est arrivée après l'expiration de l'appel. Aucun crédit n'a été débité ; relancez-la.");
  }
  return json({ ...reponse, credits: { debites: credits, solde } });
}

class ErreurFournisseur extends Error {
  constructor(message: string, readonly coutFacture = 0) { super(message); }
}

async function rembourserEtDire(env: Env, compte: Compte, cle: string, fournisseur: Fournisseur, e: unknown): Promise<Response> {
  const message = String((e as Error).message ?? e).slice(0, 300);
  const { solde } = await rembourser(env.DB, compte.id, cle, message, e instanceof ErreurFournisseur ? e.coutFacture : 0);
  return echec(502, fournisseur, `${NOMS[fournisseur]} n'a pas abouti (${message}). Crédits rendus (solde : ${solde}).`);
}

async function interaction(env: Env, f: typeof fetch, corps: unknown) {
  const r = await f(`${urlGemini(env)}/v1beta/interactions`, {
    method: "POST",
    headers: { "x-goog-api-key": cleGemini(env), "api-revision": API_REVISION_GEMINI, "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status} : ${(await r.text()).slice(0, 200)}`);
  return lireInteraction(await r.json());
}

const lireCle = (c: { idempotence?: unknown }) => (CLE.test(String(c.idempotence ?? "")) ? String(c.idempotence) : null);

export async function routeMusique(env: Env, compte: Compte, corps: unknown, f: typeof fetch): Promise<Response> {
  const c = (corps ?? {}) as Record<string, unknown>;
  const v = validerMusique(c);
  if (!v.ok) return echec(400, "requete", v.erreur);
  const cle = lireCle(c);
  if (!cle) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  if (!cleGemini(env)) return echec(503, "pas-ouvert", "La musique générée n'est pas configurée sur ce service (clé Gemini absente).");
  const credits = creditsMusique();
  const cout = coutMusiqueUsd(v.modele);
  const p = await preparerAppel(env, compte, cle, "musique", credits, cout, "gemini");
  if (p instanceof Response) return p;
  try {
    const r = await interaction(env, f, corpsMusique(v.modele, v.prompt));
    if (!r.audio) throw new Error("Lyria n'a rendu aucun audio");
    return finir(env, compte, cle, v.modele, cout, { audio: r.audio.data, mime: r.audio.mime, texte: r.texte, modele: v.modele, cout }, credits, p.solde);
  } catch (e) {
    return rembourserEtDire(env, compte, cle, "gemini", e);
  }
}

export async function routeImages(env: Env, compte: Compte, corps: unknown, f: typeof fetch): Promise<Response> {
  const c = (corps ?? {}) as Record<string, unknown>;
  const v = validerImages(c);
  if (!v.ok) return echec(400, "requete", v.erreur);
  const cle = lireCle(c);
  if (!cle) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  if (!cleGemini(env)) return echec(503, "pas-ouvert", "Les images générées ne sont pas configurées sur ce service (clé Gemini absente).");
  const credits = creditsImages(v.n);
  const cout = coutImagesUsd(v.n);
  const p = await preparerAppel(env, compte, cle, "images", credits, cout, "gemini");
  if (p instanceof Response) return p;
  const images: { data: string; mime: string }[] = [];
  try {
    // Une image par appel (le modèle en rend une) ; un échec en route rend les crédits, les images faites restent
    // comptées dans la dépense du mois (Google les facture).
    for (let k = 0; k < v.n; k++) {
      const r = await interaction(env, f, corpsImage(v.prompt, v.format)).catch((e) => { throw new ErreurFournisseur((e as Error).message, coutImagesUsd(images.length)); });
      const img = r.images.at(-1);
      if (!img) throw new ErreurFournisseur("Gemini n'a rendu aucune image", coutImagesUsd(images.length + 1));
      images.push(img);
    }
    return finir(env, compte, cle, MODELE_IMAGE, cout, { images, modele: MODELE_IMAGE, cout }, credits, p.solde);
  } catch (e) {
    return rembourserEtDire(env, compte, cle, "gemini", e);
  }
}

const enTetesReplicate = (env: Env) => ({ authorization: `Bearer ${jetonReplicate(env)}`, "content-type": "application/json" });

/** Prédiction finie : vidéo téléchargée (bornée), fin au grand livre. */
async function livrerPlan(env: Env, compte: Compte, a: { cle: string; credits: number; duree: number }, url: string, f: typeof fetch, solde: number): Promise<Response> {
  const cout = coutPlanUsd(a.duree);
  const r = await f(url);
  if (!r.ok) throw new ErreurFournisseur(`vidéo de Replicate illisible (${r.status})`, cout);
  const octets = await r.arrayBuffer();
  if (octets.byteLength > VIDEO_MAX_MO * 1024 * 1024) throw new ErreurFournisseur(`vidéo de plus de ${VIDEO_MAX_MO} Mo`, cout);
  return finir(env, compte, a.cle, MODELE_PLAN, cout, { etat: "fait", video: base64(octets), mime: "video/mp4", modele: MODELE_PLAN, cout, duree: a.duree }, a.credits, solde);
}

export async function routePlan(env: Env, compte: Compte, corps: unknown, f: typeof fetch): Promise<Response> {
  const c = (corps ?? {}) as Record<string, unknown>;
  const v = validerPlan(c);
  if (!v.ok) return echec(400, "requete", v.erreur);
  const cle = lireCle(c);
  if (!cle) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  if (!jetonReplicate(env)) return echec(503, "pas-ouvert", "Les plans vidéo générés ne sont pas configurés sur ce service (jeton Replicate absent).");
  const credits = creditsPlan(v.duree);
  const cout = coutPlanUsd(v.duree);
  const p = await preparerAppel(env, compte, cle, "plans", credits, cout, "replicate");
  if (p instanceof Response) return p;
  try {
    const r = await f(`${urlReplicate(env)}/v1/models/${MODELE_PLAN}/predictions`, {
      method: "POST", headers: { ...enTetesReplicate(env), prefer: "wait=50", "cancel-after": ANNULER_APRES }, body: JSON.stringify(corpsPlan(v.prompt, v.format, v.duree)),
    });
    if (!r.ok) throw new Error(`Replicate ${r.status} : ${(await r.text()).slice(0, 200)}`);
    const e = etatPrediction(await r.json());
    if (e.etat === "echec") throw new Error(e.erreur);
    if (e.etat === "fait") return await livrerPlan(env, compte, { cle, credits, duree: v.duree }, e.url, f, p.solde);
    await noterEnCours(env.DB, compte.id, cle, JSON.stringify({ prediction: e.id, duree: v.duree }));
    return json({ etat: "en_cours", cle, credits: { debites: credits, solde: p.solde } }, 202);
  } catch (e) {
    return rembourserEtDire(env, compte, cle, "replicate", e);
  }
}

export async function routeSuiviPlan(env: Env, compte: Compte, cle: string, f: typeof fetch): Promise<Response> {
  if (!CLE.test(cle)) return echec(400, "requete", "clé invalide");
  await expirer(env.DB, compte.id);
  const a = await lireAppel(env.DB, compte.id, cle);
  if (!a || a.route !== "plans") return echec(404, "introuvable", "plan inconnu pour ce compte");
  if (a.etat === "fait") return rejouer(env, compte, a);
  if (a.etat === "echec") return echec(502, "replicate", `Ce plan a échoué (${(a.erreur ?? "").slice(0, 200)}). Crédits rendus.`);
  const suivi = JSON.parse(a.reponse ?? "{}") as { prediction?: string; duree?: number };
  if (!suivi.prediction) return json({ etat: "en_cours", cle }, 202);
  const solde = (await compteParId(env.DB, compte.id))?.solde ?? compte.solde;
  // Replicate injoignable un moment (statut d'erreur, coupure réseau, réponse illisible) : on redemandera. La
  // prédiction continue et sera facturée ; seul un échec dit par Replicate rend les crédits (sinon expirer() le fait).
  let e: ReturnType<typeof etatPrediction>;
  try {
    const r = await f(`${urlReplicate(env)}/v1/predictions/${encodeURIComponent(suivi.prediction)}`, { headers: enTetesReplicate(env) });
    if (!r.ok) return json({ etat: "en_cours", cle }, 202);
    e = etatPrediction(await r.json());
  } catch {
    return json({ etat: "en_cours", cle }, 202);
  }
  try {
    if (e.etat === "en_cours") return json({ etat: "en_cours", cle }, 202);
    if (e.etat === "echec") throw new Error(e.erreur);
    return await livrerPlan(env, compte, { cle, credits: a.credits, duree: suivi.duree ?? 5 }, e.url, f, solde);
  } catch (e) {
    return rembourserEtDire(env, compte, cle, "replicate", e);
  }
}
