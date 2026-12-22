// Forfaits côté Worker (lot 1.3) : forfait du compte, crédits offerts à l'ouverture, jeton de forfait signé, et
// l'endroit où un abonnement Stripe posera un forfait (lot 1.2, attend Alexis : rien de Stripe n'est branché ici).
//   GET /v1/forfait   (session)   {forfait, nom, jusqua, limites, jeton, expire, clePublique?}
// Le jeton porte les limites du forfait ; le moteur (app) et le studio web le vérifient avec la clé publique figée
// dans leur version (src/forfait/cle.ts). `clePublique` n'est rendue qu'en local (studio web de développement).
import { signerJeton, type ContenuJeton } from "../../src/forfait/jeton";
import type { Limites } from "../../src/forfait/limites";
import { APPAREIL_OUBLI_JOURS, APPAREILS_MAX, creditsOfferts, DUREE_JETON_JOURS, FORFAITS, forfaitConnu, type Env } from "./config";
import { adresseCanonique, domaineJetable } from "./adresses";

export type ForfaitCompte = { forfait: string; jusqua: string | null; source: string };
export const SOURCES = ["stripe", "admin", "beta"] as const;
export type SourceForfait = (typeof SOURCES)[number];

/** Forfait en vigueur : celui du compte tant que `forfait_jusqua` n'est pas passé, sinon le gratuit. */
export async function forfaitDuCompte(db: D1Database, compte: string, maintenant = new Date()): Promise<ForfaitCompte> {
  const r = await db.prepare("SELECT forfait, forfait_jusqua AS jusqua, forfait_source AS source FROM comptes WHERE id = ?1").bind(compte).first<ForfaitCompte>();
  if (!r || !forfaitConnu(r.forfait) || (r.jusqua && Date.parse(r.jusqua) <= maintenant.getTime())) return { forfait: "decouverte", jusqua: null, source: r?.source ?? "" };
  return r;
}

/**
 * Pose un forfait sur un compte, avec sa fin (null : sans fin) et son origine. Stripe (lot 1.2, src/stripe.ts) l'appelle
 * depuis ses webhooks avec { source: "stripe", reference: id de l'abonnement, jusqua: fin de la période payée + grâce } ;
 * `jusqua` n'est prolongé que par une facture payée. Les crédits du mois partent à `invoice.paid` (clé = id de la facture).
 */
export async function poserForfait(db: D1Database, compte: string, forfait: string, o: { source: SourceForfait; reference?: string; jusqua?: string | null }): Promise<void> {
  if (!forfaitConnu(forfait)) throw new Error(`forfait inconnu : ${forfait}`);
  if (!SOURCES.includes(o.source)) throw new Error(`origine inconnue : ${o.source}`);
  if (o.jusqua && !Number.isFinite(Date.parse(o.jusqua))) throw new Error("date de fin invalide");
  const date = new Date().toISOString();
  const r = await db.batch([
    db.prepare("UPDATE comptes SET forfait = ?2, forfait_jusqua = ?3, forfait_source = ?4, forfait_reference = ?5 WHERE id = ?1")
      .bind(compte, forfait, o.jusqua ?? null, o.source, o.reference ?? ""),
    db.prepare("INSERT INTO historique_forfaits (compte, forfait, jusqua, source, reference, date) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1")
      .bind(compte, forfait, o.jusqua ?? null, o.source, o.reference ?? "", date),
  ]);
  if (r[0].meta.changes !== 1) throw new Error("compte introuvable");
}

// Ajout de crédits par l'identifiant du compte, idempotent par clé (mêmes garanties que crediter, grand-livre.ts).
export async function ajouter(db: D1Database, compte: string, credits: number, cle: string, motif: string): Promise<boolean> {
  if (!Number.isInteger(credits) || credits <= 0) return false;
  const [ajout] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO mouvements (compte, cle, type, credits, motif, date) SELECT id, ?2, 'ajout', ?3, ?4, ?5 FROM comptes WHERE id = ?1")
      .bind(compte, cle, credits, motif, new Date().toISOString()),
    db.prepare("UPDATE comptes SET solde = solde + ?2 WHERE id = ?1 AND changes() = 1").bind(compte, credits),
  ]);
  return ajout.meta.changes === 1;
}

/**
 * Crédits offerts à l'ouverture (10, décision 10) : une fois par compte ET une fois par boîte (adresse canonique :
 * les alias d'une même boîte n'en ouvrent pas d'autres) ; rien pour un domaine jetable de la liste. La réservation de
 * l'adresse, le mouvement et le solde partent dans une même transaction, chacun conditionné au précédent.
 */
export async function offrirCredits(env: Env, compte: string, email: string): Promise<boolean> {
  const n = creditsOfferts(env);
  if (!Number.isInteger(n) || n <= 0 || domaineJetable(env, email)) return false;
  const date = new Date().toISOString();
  const [adresse, mouvement] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO offres (adresse, compte, date) VALUES (?1, ?2, ?3)").bind(adresseCanonique(email), compte, date),
    env.DB.prepare("INSERT OR IGNORE INTO mouvements (compte, cle, type, credits, motif, date) SELECT ?1, 'offert-ouverture', 'ajout', ?2, 'crédits offerts à l''ouverture du compte', ?3 WHERE changes() = 1")
      .bind(compte, n, date),
    env.DB.prepare("UPDATE comptes SET solde = solde + ?2 WHERE id = ?1 AND changes() = 1").bind(compte, n),
  ]);
  return adresse.meta.changes === 1 && mouvement.meta.changes === 1;
}

/** Crédits d'une échéance payée : ceux du forfait, une fois par facture (Stripe verse par `ajouter`, avec les mêmes clés `echeance:<facture>`). */
export async function verserCreditsDuMois(db: D1Database, compte: string, forfait: string, facture: string): Promise<boolean> {
  if (!forfaitConnu(forfait)) throw new Error(`forfait inconnu : ${forfait}`);
  return ajouter(db, compte, FORFAITS[forfait].creditsMois, `echeance:${facture}`, `crédits du forfait ${FORFAITS[forfait].nom}`);
}

export const limitesDuForfait = (forfait: string): Limites => (FORFAITS[forfait] ?? FORFAITS.decouverte).limites;

/**
 * Appareil du compte : déjà connu, sa date de passage est mise à jour ; nouveau, il est ajouté seulement si le compte
 * en a moins de APPAREILS_MAX vus depuis 30 jours (une instruction : deux demandes simultanées ne dépassent pas).
 */
export async function enregistrerAppareil(db: D1Database, compte: string, cle: string, maintenant = new Date()): Promise<boolean> {
  const vu = maintenant.toISOString();
  const connu = await db.prepare("UPDATE appareils SET vu = ?3 WHERE compte = ?1 AND cle = ?2").bind(compte, cle, vu).run();
  if (connu.meta.changes === 1) return true;
  const oubli = new Date(maintenant.getTime() - APPAREIL_OUBLI_JOURS * 86_400_000).toISOString();
  const r = await db.prepare(`INSERT OR IGNORE INTO appareils (compte, cle, cree, vu) SELECT ?1, ?2, ?3, ?3
    WHERE (SELECT COUNT(*) FROM appareils WHERE compte = ?1 AND vu > ?4) < ?5`).bind(compte, cle, vu, oubli, APPAREILS_MAX).run();
  return r.meta.changes === 1;
}

/** Jeton signé pour un appareil : forfait en vigueur et ses limites, 7 jours ou jusqu'à la fin du forfait si elle vient avant. */
export async function jetonDuCompte(env: Env, compte: string, appareil: string, maintenant = new Date()): Promise<{ jeton: string; expire: string; forfait: ForfaitCompte; limites: Limites } | null> {
  if (!env.FORFAIT_CLE_PRIVEE) return null;
  const forfait = await forfaitDuCompte(env.DB, compte, maintenant);
  const limites = limitesDuForfait(forfait.forfait);
  let fin = maintenant.getTime() + DUREE_JETON_JOURS * 86_400_000;
  if (forfait.jusqua) fin = Math.min(fin, Date.parse(forfait.jusqua));
  const contenu: ContenuJeton = { v: 1, compte, appareil, limites, emis: maintenant.toISOString(), expire: new Date(fin).toISOString() };
  return { jeton: await signerJeton(contenu, env.FORFAIT_CLE_PRIVEE), expire: contenu.expire, forfait, limites };
}
