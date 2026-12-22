// Stripe dans le Worker (lot 1.2) : Checkout (abonnements et recharge) avec Managed Payments, changement de forfait,
// portail client, webhooks signés. Les crédits passent TOUJOURS par le grand livre (clé unique par facture ou par
// session : jamais de double crédit, même si Stripe renvoie l'événement ou si deux livraisons se croisent).
//   GET  /v1/grille               (public)    grille de prix provisoire + état du paiement (src/forfait/grille.ts)
//   GET  /v1/stripe/etat          (session)   abonnement, forfait, portail disponible
//   POST /v1/stripe/checkout      (session)   {offre, langue} → {url}   offre = perso | solo | pro | studio | recharge
//   POST /v1/stripe/changer       (session)   {forfait} → changement de forfait d'un abonnement existant
//   POST /v1/stripe/portail       (session)   → {url} du portail client (moyen de paiement, factures, résiliation)
//   POST /v1/stripe/webhook       (signé)     événements Stripe
//
// Règles de crédits (plan section 7) :
//   facture d'abonnement payée (création, échéance)   crédits du forfait de la facture, une fois par facture
//   montée de forfait (facture de prorata payée)      complément = crédits du nouveau forfait − crédits de l'ancien
//   descente de forfait                               prend effet à l'échéance : le forfait payé reste jusqu'à la fin de la période
//   échec de paiement                                 aucun crédit ; le forfait vaut jusqu'à la fin de la période payée + grâce, puis retour au gratuit
//   recharge payée                                    RECHARGE.credits, une fois par session
//   remboursement                                     crédits repris au prorata du montant remboursé, dans la limite du solde
// `forfait_jusqua` n'est prolongé QUE par une facture payée : un renouvellement non payé ne donne jamais un mois gratuit.
import { estOffre, FORFAITS_GRILLE, GRACE_JOURS, grillePublique, rangForfait, RECHARGE } from "../../src/forfait/grille";
import { echec, json } from "./claude";
import { FORFAITS, forfaitConnu, nombre, type Env } from "./config";
import { ajouter, forfaitDuCompte, poserForfait } from "./forfaits";
import { clientStripe, configStripe, ErreurStripe, TOLERANCE_PAR_DEFAUT_S, verifierSignature, type Any, type ClientStripe, type ConfigStripe } from "./stripe-api";

export const TAILLE_MAX_WEBHOOK = 1024 * 1024;
const EVENEMENT_PERIME_MS = 5 * 60_000; // un traitement « en_cours » plus ancien est repris

const prixDe = (env: Env, offre: string): string | undefined => (env as unknown as Record<string, string | undefined>)[`STRIPE_PRIX_${offre.toUpperCase()}`] || undefined;
/** Offre (forfait ou recharge) d'un identifiant de prix Stripe ; undefined si ce n'est pas un des nôtres. */
const offreDuPrix = (env: Env, prix: unknown): string | undefined => (typeof prix === "string" && prix ? [...Object.keys(FORFAITS_GRILLE), RECHARGE.id].find((o) => prixDe(env, o) === prix) : undefined);
const iso = (epoch: number) => new Date(epoch * 1000).toISOString();
const avecGrace = (epoch: number) => new Date(epoch * 1000 + GRACE_JOURS * 86_400_000).toISOString();

// ── Lectures tolérantes (formes avant et après la version « basil » de l'API) ───────────────────────────────────────
const finPeriodeAbonnement = (s: Any): number | null => Number(s?.current_period_end ?? s?.items?.data?.[0]?.current_period_end) || null;
const prixAbonnement = (env: Env, s: Any) => offreDuPrix(env, s?.items?.data?.[0]?.price?.id ?? s?.items?.data?.[0]?.plan?.id);
const idObjet = (x: Any): string => (typeof x === "string" ? x : String(x?.id ?? ""));
type Ligne = { offre: string | undefined; proration: boolean; montant: number; fin: number | null };
const lignesFacture = (env: Env, f: Any): Ligne[] => (f?.lines?.data ?? []).map((l: Any) => ({
  offre: offreDuPrix(env, l?.price?.id ?? l?.pricing?.price_details?.price ?? l?.plan?.id),
  proration: Boolean(l?.proration ?? l?.parent?.subscription_item_details?.proration),
  montant: Number(l?.amount ?? 0), fin: Number(l?.period?.end) || null,
}));
const abonnementDeFacture = (f: Any) => idObjet(f?.subscription ?? f?.parent?.subscription_details?.subscription);
const metadonneesDeFacture = (f: Any): Record<string, string> => f?.subscription_details?.metadata ?? f?.parent?.subscription_details?.metadata ?? f?.metadata ?? {};

class ErreurTransitoire extends Error {} // Stripe réessaiera (compte pas encore relié, par exemple)

// ── Base ────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Brut = { forfait: string; jusqua: string | null; source: string; reference: string };
async function lireBrut(db: D1Database, compte: string): Promise<Brut | null> {
  return db.prepare("SELECT forfait, forfait_jusqua AS jusqua, forfait_source AS source, forfait_reference AS reference FROM comptes WHERE id = ?1").bind(compte).first<Brut>();
}
async function lier(db: D1Database, client: string, compte: string): Promise<void> {
  if (client) await db.prepare("INSERT OR IGNORE INTO stripe_clients (client, compte, date) VALUES (?1, ?2, ?3)").bind(client, compte, new Date().toISOString()).run();
}
async function clientDuCompte(db: D1Database, compte: string): Promise<string | null> {
  return (await db.prepare("SELECT client FROM stripe_clients WHERE compte = ?1 ORDER BY date DESC LIMIT 1").bind(compte).first<{ client: string }>())?.client ?? null;
}
async function trouverCompte(db: D1Database, metadonnees: Record<string, string> | undefined, client: string): Promise<string> {
  const m = metadonnees?.compte;
  if (m && (await db.prepare("SELECT 1 AS x FROM comptes WHERE id = ?1").bind(m).first())) { await lier(db, client, m); return m; }
  if (client) {
    const c = await db.prepare("SELECT compte FROM stripe_clients WHERE client = ?1").bind(client).first<{ compte: string }>();
    if (c) return c.compte;
  }
  throw new ErreurTransitoire(`compte inconnu pour le client ${client || "?"}`);
}
/** Pose le forfait seulement s'il change (l'historique ne s'allonge pas à chaque livraison rejouée). */
async function appliquer(db: D1Database, compte: string, forfait: string, reference: string, jusqua: string | null): Promise<void> {
  const cur = await lireBrut(db, compte);
  if (cur && cur.forfait === forfait && cur.reference === reference && cur.source === "stripe" && cur.jusqua === jusqua) return;
  await poserForfait(db, compte, forfait, { source: "stripe", reference, jusqua });
}
const plusTardif = (a: string | null, b: string | null) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);

async function enregistrerPaiement(db: D1Database, p: { cle: string; compte: string; genre: "abonnement" | "recharge"; credits: number; montant: number; client: string; intention: string; charge: string }): Promise<void> {
  await db.prepare("INSERT OR IGNORE INTO stripe_paiements (cle, compte, genre, credits, montant, client, intention, charge, date) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)")
    .bind(p.cle, p.compte, p.genre, p.credits, p.montant, p.client, p.intention, p.charge, new Date().toISOString()).run();
}

// ── Événements ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Resultat = "traite" | "ignore";

async function surAbonnement(env: Env, type: string, s: Any): Promise<Resultat> {
  const db = env.DB;
  const client = idObjet(s.customer);
  const compte = await trouverCompte(db, s.metadata, client);
  const cur = await lireBrut(db, compte);
  if (!cur) return "ignore";
  const fini = type === "customer.subscription.deleted" || ["canceled", "unpaid", "incomplete_expired"].includes(s.status);
  if (fini) {
    // Seulement si c'est l'abonnement en vigueur : la fin d'un ancien ne coupe pas un nouveau.
    if (cur.reference !== s.id) return "ignore";
    await appliquer(db, compte, "decouverte", s.id, null);
    return "traite";
  }
  if (!["active", "trialing"].includes(s.status)) return "ignore"; // past_due, incomplete… : rien ne change ici, ni crédit ni prolongation
  const offre = prixAbonnement(env, s);
  if (!offre || offre === RECHARGE.id || !forfaitConnu(offre)) return "ignore";
  if (cur.reference !== s.id || cur.source !== "stripe") {
    const fin = finPeriodeAbonnement(s);
    await appliquer(db, compte, offre, s.id, fin ? avecGrace(fin) : null); // nouvel abonnement actif = payé
    return "traite";
  }
  // Même abonnement : montée tout de suite (déjà payée), descente à l'échéance (facture du cycle), jamais de prolongation ici.
  if (rangForfait(offre) > rangForfait(cur.forfait)) { await appliquer(db, compte, offre, s.id, cur.jusqua); return "traite"; }
  return "ignore";
}

async function surFacturePayee(env: Env, f: Any): Promise<Resultat> {
  const db = env.DB;
  const client = idObjet(f.customer);
  const abonnement = abonnementDeFacture(f);
  if (!abonnement) return "ignore"; // facture sans abonnement : pas la nôtre
  const compte = await trouverCompte(db, metadonneesDeFacture(f), client);
  const lignes = lignesFacture(env, f);
  const raison = String(f.billing_reason ?? "");
  const intention = idObjet(f.payment_intent);
  const charge = idObjet(f.charge);
  const montant = Number(f.amount_paid ?? 0);

  if (raison === "subscription_create" || raison === "subscription_cycle") {
    const ligne = lignes.find((l) => !l.proration && l.offre && l.offre !== RECHARGE.id && forfaitConnu(l.offre));
    if (!ligne?.offre) return "ignore";
    const credits = FORFAITS[ligne.offre].creditsMois;
    const fin = Math.max(...lignes.filter((l) => !l.proration && l.fin).map((l) => l.fin as number), 0);
    if (credits > 0) {
      await enregistrerPaiement(db, { cle: f.id, compte, genre: "abonnement", credits, montant, client, intention, charge });
      await ajouter(db, compte, credits, `echeance:${f.id}`, `crédits du forfait ${FORFAITS[ligne.offre].nom} (facture ${f.id})`);
    }
    const cur = await lireBrut(db, compte);
    const jusqua = fin ? avecGrace(fin) : cur?.jusqua ?? null;
    await appliquer(db, compte, ligne.offre, abonnement, cur?.reference === abonnement ? plusTardif(cur.jusqua, jusqua) : jusqua);
    return "traite";
  }
  if (raison === "subscription_update") {
    // Prorata d'un changement de forfait : ligne positive = nouveau forfait, ligne négative = ancien.
    const neuve = lignes.find((l) => l.proration && l.montant > 0 && l.offre && forfaitConnu(l.offre))?.offre;
    const ancienne = lignes.find((l) => l.proration && l.montant < 0 && l.offre && forfaitConnu(l.offre))?.offre;
    if (!neuve || rangForfait(neuve) <= (ancienne ? rangForfait(ancienne) : -1)) return "ignore"; // descente : à l'échéance
    const complement = Math.max(0, FORFAITS[neuve].creditsMois - (ancienne ? FORFAITS[ancienne].creditsMois : 0));
    if (complement > 0) {
      await enregistrerPaiement(db, { cle: f.id, compte, genre: "abonnement", credits: complement, montant, client, intention, charge });
      await ajouter(db, compte, complement, `echeance:${f.id}`, `complément de crédits : ${ancienne ? FORFAITS[ancienne].nom : "?"} → ${FORFAITS[neuve].nom} (facture ${f.id})`);
    }
    const cur = await lireBrut(db, compte);
    await appliquer(db, compte, neuve, abonnement, cur?.reference === abonnement ? cur.jusqua : null);
    return "traite";
  }
  return "ignore";
}

async function surRecharge(env: Env, s: Any): Promise<Resultat> {
  if (s.mode !== "payment" || s.payment_status !== "paid") return "ignore";
  const db = env.DB;
  const client = idObjet(s.customer);
  const compte = await trouverCompte(db, { ...s.metadata, compte: s.client_reference_id ?? s.metadata?.compte }, client);
  if ((s.metadata?.offre ?? RECHARGE.id) !== RECHARGE.id) return "ignore";
  await enregistrerPaiement(db, { cle: s.id, compte, genre: "recharge", credits: RECHARGE.credits, montant: Number(s.amount_total ?? 0), client, intention: idObjet(s.payment_intent), charge: "" });
  await ajouter(db, compte, RECHARGE.credits, `recharge:${s.id}`, `recharge de ${RECHARGE.credits} crédits (session ${s.id})`);
  return "traite";
}

async function surSessionTerminee(env: Env, type: string, s: Any): Promise<Resultat> {
  const client = idObjet(s.customer);
  const compte = s.client_reference_id ?? s.metadata?.compte;
  if (compte && client && (await env.DB.prepare("SELECT 1 AS x FROM comptes WHERE id = ?1").bind(compte).first())) await lier(env.DB, client, compte);
  return s.mode === "payment" || type !== "checkout.session.completed" ? surRecharge(env, s) : "traite";
}

/**
 * Remboursement : on retrouve le paiement crédité par la facture, l'intention de paiement, ou à défaut (client, montant),
 * puis on reprend au prorata ce qui a été remboursé. La reprise est limitée au solde (jamais négatif) ; une reprise
 * partielle n'est pas rattrapée plus tard (les crédits dépensés le sont). Une clé par montant remboursé : un événement
 * rejoué ne reprend rien de plus, et un remboursement complémentaire reprend la différence.
 */
async function surRemboursement(env: Env, c: Any): Promise<Resultat> {
  const db = env.DB;
  const cles = [idObjet(c.invoice), idObjet(c.payment_intent)].filter(Boolean);
  let p = await db.prepare("SELECT cle, compte, credits, montant FROM stripe_paiements WHERE cle = ?1 OR (intention != '' AND intention = ?2)").bind(cles[0] ?? "", cles[1] ?? cles[0] ?? "").first<{ cle: string; compte: string; credits: number; montant: number }>();
  if (!p && idObjet(c.customer)) {
    p = await db.prepare("SELECT cle, compte, credits, montant FROM stripe_paiements WHERE client = ?1 AND montant = ?2 ORDER BY date DESC LIMIT 1").bind(idObjet(c.customer), Number(c.amount)).first();
  }
  if (!p || !(Number(c.amount) > 0)) return "ignore";
  const rembourse = Math.min(Number(c.amount_refunded ?? 0), Number(c.amount));
  const cible = Math.floor((p.credits * rembourse) / Number(c.amount));
  if (cible <= 0) return "ignore";
  const cle = `retrait:${p.cle}:${rembourse}`;
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO mouvements (compte, cle, type, credits, motif, date)
      SELECT p.compte, ?2, 'retrait', -MIN(c.solde, ?3 - p.retire), ?4, ?5 FROM stripe_paiements p JOIN comptes c ON c.id = p.compte
      WHERE p.cle = ?1 AND ?3 > p.retire AND c.solde > 0`).bind(p.cle, cle, cible, `remboursement Stripe (${rembourse} / ${c.amount})`, new Date().toISOString()),
    db.prepare("UPDATE comptes SET solde = solde + (SELECT credits FROM mouvements WHERE compte = ?1 AND cle = ?2 AND type = 'retrait') WHERE id = ?1 AND changes() = 1").bind(p.compte, cle),
    db.prepare("UPDATE stripe_paiements SET retire = ?2 WHERE cle = ?1 AND retire < ?2").bind(p.cle, cible),
  ]);
  return "traite";
}

export async function traiterEvenement(env: Env, ev: Any): Promise<Resultat> {
  const o = ev?.data?.object;
  switch (ev?.type) {
    case "customer.subscription.created": case "customer.subscription.updated": case "customer.subscription.deleted": return surAbonnement(env, ev.type, o);
    case "invoice.paid": return surFacturePayee(env, o);
    case "checkout.session.completed": case "checkout.session.async_payment_succeeded": return surSessionTerminee(env, ev.type, o);
    case "charge.refunded": return surRemboursement(env, o);
    case "invoice.payment_failed": console.log(`[stripe] paiement refusé : facture ${o?.id}, client ${idObjet(o?.customer)} (aucun crédit, forfait inchangé jusqu'à la fin de la période payée + grâce)`); return "ignore";
    default: return "ignore";
  }
}

// ── Webhook ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function routeWebhook(env: Env, req: Request): Promise<Response> {
  const c = configStripe(env);
  if (!c.ok) return echec(503, c.code, c.message);
  if (!c.secretWebhook) return echec(503, "non-configure", "STRIPE_WEBHOOK_SECRET absent : webhook refusé.");
  if (Number(req.headers.get("content-length") ?? 0) > TAILLE_MAX_WEBHOOK) return echec(413, "trop-gros", "événement trop gros");
  const corps = await req.text();
  if (corps.length > TAILLE_MAX_WEBHOOK) return echec(413, "trop-gros", "événement trop gros");
  const verdict = await verifierSignature(corps, req.headers.get("stripe-signature"), c.secretWebhook, nombre(env.STRIPE_TOLERANCE_S, TOLERANCE_PAR_DEFAUT_S));
  if (verdict !== "ok") return echec(400, "signature", `signature refusée (${verdict})`);
  let ev: Any;
  try { ev = JSON.parse(corps); } catch { return echec(400, "requete", "JSON illisible"); }
  if (typeof ev?.id !== "string" || typeof ev?.type !== "string") return echec(400, "requete", "événement sans identifiant ni type");
  // Un événement de production n'est jamais traité sans le drapeau du mode réel, même signé par un secret valable.
  if (ev.livemode === true && c.mode !== "reel") return echec(400, "mode-reel-refuse", "événement de production refusé : mode réel non autorisé");
  if (ev.livemode === false && c.mode === "reel") return echec(400, "mode", "événement de test reçu en mode réel");

  const db = env.DB;
  const maintenant = new Date();
  const limite = new Date(maintenant.getTime() - EVENEMENT_PERIME_MS).toISOString();
  const pris = await db.prepare("INSERT OR IGNORE INTO stripe_evenements (id, type, etat, recu) VALUES (?1, ?2, 'en_cours', ?3)").bind(ev.id, ev.type, maintenant.toISOString()).run();
  if (pris.meta.changes !== 1) {
    const vu = await db.prepare("SELECT etat FROM stripe_evenements WHERE id = ?1").bind(ev.id).first<{ etat: string }>();
    if (vu?.etat === "fait") return json({ recu: true, deja: true });
    // en cours : repris seulement s'il est périmé (un Worker mort en route), sinon Stripe réessaiera.
    const repris = await db.prepare("UPDATE stripe_evenements SET recu = ?2 WHERE id = ?1 AND etat = 'en_cours' AND recu < ?3").bind(ev.id, maintenant.toISOString(), limite).run();
    if (repris.meta.changes !== 1) return echec(409, "en-cours", "événement en cours de traitement");
  }
  try {
    const r = await traiterEvenement(env, ev);
    await db.prepare("UPDATE stripe_evenements SET etat = 'fait' WHERE id = ?1").bind(ev.id).run();
    return json({ recu: true, [r]: true });
  } catch (e) {
    await db.prepare("DELETE FROM stripe_evenements WHERE id = ?1 AND etat = 'en_cours'").bind(ev.id).run();
    console.error(`[stripe] ${ev.type} ${ev.id} : ${(e as Error).message}`);
    return echec(500, e instanceof ErreurTransitoire ? "compte-inconnu" : "traitement", "événement non traité, à renvoyer");
  }
}

// ── Routes du client ────────────────────────────────────────────────────────────────────────────────────────────────
export function routeGrille(env: Env): Response {
  const c = configStripe(env);
  const reponse = json({ ...grillePublique(), paiement: { actif: c.ok && Boolean(c.secretWebhook), mode: c.ok ? c.mode : null, ...(c.ok ? {} : { raison: c.code }) } });
  reponse.headers.set("access-control-allow-origin", "*"); // données publiques
  reponse.headers.set("cache-control", "public, max-age=300");
  return reponse;
}

type Compte = { id: string; email: string };

async function abonnementActif(db: D1Database, compte: string): Promise<{ id: string; forfait: string; jusqua: string | null } | null> {
  const f = await forfaitDuCompte(db, compte);
  const brut = await lireBrut(db, compte);
  if (!brut || f.forfait === "decouverte" || brut.source !== "stripe" || !brut.reference.startsWith("sub_")) return null;
  return { id: brut.reference, forfait: f.forfait, jusqua: f.jusqua };
}

function adresseRetour(env: Env, etat: "ok" | "annule" | "portail"): string | null {
  const base = env.URL_RETOUR_PAIEMENT?.trim();
  if (!base) return null;
  return `${base}${base.includes("?") ? "&" : "?"}paiement=${etat}`;
}

function configOuEchec(env: Env): { c: Extract<ConfigStripe, { ok: true }> } | { reponse: Response } {
  const c = configStripe(env);
  // Clé absente (bêta, lot W9) : le client lit « pas encore ouvert », pas le nom d'une variable du service.
  return c.ok ? { c } : { reponse: echec(503, c.code, c.code === "non-configure" ? "Le paiement n'est pas configuré sur ce service." : c.message) };
}

function erreurStripe(e: unknown): Response {
  if (e instanceof ErreurStripe) return echec(e.statut >= 500 ? 502 : 400, "stripe", `Stripe : ${e.message}`);
  throw e;
}

export async function routesStripeSession(env: Env, req: Request, compte: Compte, chemin: string, corps: Any, f: typeof fetch): Promise<Response | null> {
  const cfg = configOuEchec(env);
  if ("reponse" in cfg) return chemin.startsWith("/v1/stripe/") ? cfg.reponse : null;
  const api: ClientStripe = clientStripe(cfg.c, f);
  const db = env.DB;

  if (req.method === "GET" && chemin === "/v1/stripe/etat") {
    const a = await abonnementActif(db, compte.id);
    return json({ actif: Boolean(cfg.c.secretWebhook), mode: cfg.c.mode, abonne: Boolean(a), forfait: (await forfaitDuCompte(db, compte.id)).forfait, jusqua: a?.jusqua ?? null, portail: Boolean(await clientDuCompte(db, compte.id)) });
  }
  if (req.method !== "POST") return null;

  if (chemin === "/v1/stripe/checkout") {
    const offre = corps?.offre;
    if (!estOffre(offre)) return echec(400, "offre", "offre inconnue (perso, solo, pro, studio ou recharge)");
    const prix = prixDe(env, offre);
    if (!prix) return echec(503, "non-configure", `identifiant de prix Stripe absent pour « ${offre} » (STRIPE_PRIX_${offre.toUpperCase()}).`);
    const succes = adresseRetour(env, "ok"), annule = adresseRetour(env, "annule");
    if (!succes || !annule) return echec(503, "non-configure", "URL_RETOUR_PAIEMENT absente : Stripe ne saurait pas où ramener le client.");
    if (offre !== RECHARGE.id && (await abonnementActif(db, compte.id))) return echec(409, "deja-abonne", "Un abonnement est déjà actif : changez de forfait ou ouvrez le portail.");
    const client = await clientDuCompte(db, compte.id);
    const abonnement = offre !== RECHARGE.id;
    try {
      const s = await api.post("/v1/checkout/sessions", {
        mode: abonnement ? "subscription" : "payment",
        line_items: [{ price: prix, quantity: 1 }],
        managed_payments: { enabled: true }, // Stripe vendeur officiel : TVA, litiges et reçus (décision 7 du 8/12)
        client_reference_id: compte.id,
        ...(client ? { customer: client } : { customer_email: compte.email, ...(abonnement ? {} : { customer_creation: "always" }) }),
        metadata: { compte: compte.id, offre },
        ...(abonnement ? { subscription_data: { metadata: { compte: compte.id, offre } } } : { payment_intent_data: { metadata: { compte: compte.id, offre } } }),
        locale: corps?.langue === "en" ? "en" : "fr",
        success_url: succes, cancel_url: annule,
      });
      if (typeof s.url !== "string") return echec(502, "stripe", "Stripe n'a pas rendu d'adresse de paiement");
      return json({ url: s.url });
    } catch (e) { return erreurStripe(e); }
  }

  if (chemin === "/v1/stripe/changer") {
    const cible = corps?.forfait;
    if (typeof cible !== "string" || !estOffre(cible) || cible === RECHARGE.id) return echec(400, "offre", "forfait inconnu");
    const a = await abonnementActif(db, compte.id);
    if (!a) return echec(409, "pas-abonne", "Aucun abonnement actif : abonnez-vous d'abord.");
    const prix = prixDe(env, cible);
    if (!prix) return echec(503, "non-configure", `identifiant de prix Stripe absent pour « ${cible} ».`);
    try {
      const s = await api.get(`/v1/subscriptions/${encodeURIComponent(a.id)}`);
      if (!["active", "trialing"].includes(s.status)) return echec(409, "abonnement", "L'abonnement n'est pas actif (paiement en retard ou terminé) : ouvrez le portail.");
      const actuel = prixAbonnement(env, s);
      if (actuel === cible) return echec(409, "meme-forfait", "Vous êtes déjà à ce forfait.");
      const montee = rangForfait(cible) > (actuel ? rangForfait(actuel) : -1);
      const item = s.items?.data?.[0]?.id;
      if (!item) return echec(502, "stripe", "abonnement sans ligne");
      // Montée : facturée tout de suite au prorata, refusée si le paiement échoue. Descente : sans prorata, le forfait payé
      // reste jusqu'à l'échéance (surAbonnement ne baisse jamais en cours de période) puis le cycle suivant applique le nouveau.
      await api.post(`/v1/subscriptions/${encodeURIComponent(a.id)}`, {
        items: [{ id: item, price: prix }],
        proration_behavior: montee ? "always_invoice" : "none",
        ...(montee ? { payment_behavior: "error_if_incomplete" } : {}),
        metadata: { compte: compte.id, offre: cible },
      });
      return json({ ok: true, sens: montee ? "montee" : "descente", priseEffet: montee ? "immediate" : "echeance" });
    } catch (e) { return erreurStripe(e); }
  }

  if (chemin === "/v1/stripe/portail") {
    const client = await clientDuCompte(db, compte.id);
    if (!client) return echec(409, "pas-de-client", "Aucun paiement encore : le portail s'ouvre après un premier achat.");
    const retour = adresseRetour(env, "portail");
    if (!retour) return echec(503, "non-configure", "URL_RETOUR_PAIEMENT absente.");
    try {
      const s = await api.post("/v1/billing_portal/sessions", { customer: client, return_url: retour, ...(env.STRIPE_PORTAIL_CONFIG ? { configuration: env.STRIPE_PORTAIL_CONFIG } : {}), locale: corps?.langue === "en" ? "en" : "fr" });
      if (typeof s.url !== "string") return echec(502, "stripe", "Stripe n'a pas rendu d'adresse de portail");
      return json({ url: s.url });
    } catch (e) { return erreurStripe(e); }
  }
  return null;
}
