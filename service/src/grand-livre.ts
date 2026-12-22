// Grand livre des crédits (D1). Trois garanties, chacune tenue par la base et pas seulement par le code :
//   jamais de solde négatif   débit conditionnel (UPDATE ... WHERE solde >= ?) et CHECK (solde >= 0)
//   pas de double débit       un appel = une clé d'idempotence ; (compte, cle) unique dans appels, (compte, cle, type)
//                             unique dans mouvements ; un appel déjà fait est rejoué, pas refacturé
//   remboursement sur échec   l'appel passe en « echec » et ses crédits reviennent, une seule fois
//   plafonds tenus            un appel en cours compte à son coût au pire (cout_reserve_usd) ; l'insertion de l'appel
//                             et la vérification des plafonds sont une seule requête, donc atomique même sous concurrence
//   pas d'appel orphelin      un appel resté « en_cours » plus de 10 minutes (Worker mort) est remboursé et sa clé libérée
// Les écritures liées partent dans un même batch D1 (une transaction) ; `changes()` enchaîne la suivante à la précédente.
import type { Jetons } from "../../src/claude/types";

export type Compte = { id: string; email: string; solde: number };
export type Appel = {
  compte: string; cle: string; route: string; etat: "en_cours" | "fait" | "echec"; credits: number; modele: string | null;
  jetons_entree: number; jetons_sortie: number; cache_lecture: number; cache_ecriture: number; cout_usd: number;
  reponse: string | null; erreur: string | null; date: string; cout_reserve_usd: number;
};
export type Reservation =
  | { etat: "reserve"; solde: number }
  | { etat: "rejoue"; appel: Appel }
  | { etat: "en_cours" }
  | { etat: "insuffisant"; solde: number; credits: number }
  | { etat: "plafond-organisation"; depense: number }
  | { etat: "plafond-jour"; depense: number }
  | { etat: "limite-heure"; limite: number };
export type OptionsReserve = {
  coutReserve?: number; plafondMois?: number; plafondJour?: number; quand?: Date;
  /** Routes comptées dans le plafond du mois ; absent : celles d'Anthropic (toutes sauf ROUTES_HORS_ANTHROPIC). */
  routesMois?: readonly string[];
  /** Appels de cette route par compte sur la dernière heure, au plus (vérifié dans la même requête que l'insertion). */
  limiteHeure?: number;
  /** Routes comptées ensemble dans la limite par heure ; absent : la route de l'appel seule. */
  routesLimite?: readonly string[];
};

// Dépense comptée dans les plafonds : coût réel des appels finis (faits ou échoués), coût au pire des appels en cours.
const DEPENSE = "COALESCE(SUM(CASE WHEN etat = 'en_cours' THEN cout_reserve_usd ELSE cout_usd END), 0)";
const SANS_PLAFOND = 1e12;
// Routes du service qui ne passent pas par Anthropic (lots W6, W5) : elles ont leur propre plafond du mois (ElevenLabs)
// ou n'en ont pas (Workers AI, Browser Run : quelques centièmes de centime) ; toutes comptent dans le plafond du jour du compte.
// Lot 0.5 : musique et images (Gemini), plans (Replicate), chacun sous le plafond du mois de son fournisseur.
export const ROUTES_HORS_ANTHROPIC = ["voix", "transcription", "melotts", "musique", "images", "plans", "etude", "visite", "reference"] as const;
const liste = (r: readonly string[]) => r.map((x) => `'${x.replace(/'/g, "''")}'`).join(", ");
const perimetreMois = (routes?: readonly string[]) => (routes ? `route IN (${liste(routes)})` : `route NOT IN (${liste(ROUTES_HORS_ANTHROPIC)})`);
export const EXPIRATION_MIN = 10;

const maintenant = () => new Date().toISOString();

export async function compteParEmail(db: D1Database, email: string): Promise<Compte | null> {
  return db.prepare("SELECT id, email, solde FROM comptes WHERE email = ?1").bind(email).first<Compte>();
}

export async function compteParId(db: D1Database, id: string): Promise<Compte | null> {
  return db.prepare("SELECT id, email, solde FROM comptes WHERE id = ?1").bind(id).first<Compte>();
}

export async function ouvrirCompte(db: D1Database, email: string): Promise<Compte> {
  await db.prepare("INSERT INTO comptes (id, email, solde, cree) VALUES (?1, ?2, 0, ?3) ON CONFLICT(email) DO NOTHING")
    .bind(crypto.randomUUID(), email, maintenant()).run();
  return (await compteParEmail(db, email))!;
}

// Ajout de crédits : les mêmes instructions servent au Worker (crediter) et à la commande d'administration, qui passe
// par `wrangler d1 execute` (sqlCrediter). Le mouvement est unique par clé ; le solde ne bouge que s'il est inséré.
const SQL_CREDITER = [
  "INSERT INTO comptes (id, email, solde, cree) VALUES (?1, ?2, 0, ?3) ON CONFLICT(email) DO NOTHING",
  "INSERT OR IGNORE INTO mouvements (compte, cle, type, credits, motif, date) SELECT id, ?4, 'ajout', ?5, ?6, ?3 FROM comptes WHERE email = ?2",
  "UPDATE comptes SET solde = solde + ?5 WHERE email = ?2 AND changes() = 1",
] as const;

function valeursCrediter(email: string, credits: number, cle: string, motif: string, id: string, date: string) {
  if (!Number.isInteger(credits) || credits <= 0) throw new Error("crédits : un entier positif");
  return [id, email.toLowerCase(), date, cle, credits, motif] as const;
}

/** Ajout de crédits à la main (commande d'administration). Idempotent : une même clé n'ajoute qu'une fois. */
export async function crediter(db: D1Database, email: string, credits: number, cle: string, motif = "ajout manuel"): Promise<{ solde: number; ajoute: boolean }> {
  const v = valeursCrediter(email, credits, cle, motif, crypto.randomUUID(), maintenant());
  // Chaque instruction reçoit ses paramètres jusqu'au plus grand ?N qu'elle emploie.
  const parametres = (q: string) => v.slice(0, Math.max(...[...q.matchAll(/\?(\d)/g)].map((x) => Number(x[1]))));
  const [, ajout] = await db.batch(SQL_CREDITER.map((q) => db.prepare(q).bind(...parametres(q))));
  return { solde: (await compteParEmail(db, v[1]))!.solde, ajoute: ajout.meta.changes === 1 };
}

const litteral = (x: string | number) => (typeof x === "number" ? String(x) : `'${x.replace(/'/g, "''")}'`);

/** Les instructions de crediter, valeurs écrites en clair, pour `wrangler d1 execute --command` (admin.ts). */
export function sqlCrediter(email: string, credits: number, cle: string, motif: string, id: string, date: string): string {
  const v = valeursCrediter(email, credits, cle, motif, id, date);
  return SQL_CREDITER.map((q) => q.replace(/\?(\d)/g, (_, n) => litteral(v[Number(n) - 1]))).join(";\n") + ";";
}

export async function lireAppel(db: D1Database, compte: string, cle: string): Promise<Appel | null> {
  return db.prepare("SELECT * FROM appels WHERE compte = ?1 AND cle = ?2").bind(compte, cle).first<Appel>();
}

const dejaVu = (a: Appel): Reservation => (a.etat === "en_cours" ? { etat: "en_cours" } : { etat: "rejoue", appel: a });

/**
 * Réserve un appel avant de contacter Anthropic : plafonds (mois, jour) vérifiés dans la même requête que l'insertion,
 * coût au pire compté tout de suite, puis crédits débités.
 */
export async function reserver(db: D1Database, compte: string, cle: string, route: string, credits: number, o: OptionsReserve = {}): Promise<Reservation> {
  const avant = await lireAppel(db, compte, cle);
  if (avant) return dejaVu(avant);
  const quand = o.quand ?? new Date();
  const reserve = o.coutReserve ?? 0;
  const mois = o.plafondMois ?? SANS_PLAFOND;
  const jour = o.plafondJour ?? SANS_PLAFOND;
  const cree = await db.prepare(`INSERT INTO appels (compte, cle, route, etat, credits, cout_reserve_usd, date)
    SELECT ?1, ?2, ?3, 'en_cours', ?4, ?5, ?6
    WHERE (SELECT ${DEPENSE} FROM appels WHERE date >= ?7 AND ${perimetreMois(o.routesMois)}) + ?5 <= ?8
      AND (SELECT ${DEPENSE} FROM appels WHERE compte = ?1 AND date >= ?9) + ?5 <= ?10
      AND (SELECT COUNT(*) FROM appels WHERE compte = ?1 AND ${o.routesLimite ? `route IN (${liste(o.routesLimite)})` : "route = ?3"} AND date >= ?11) < ?12
    ON CONFLICT(compte, cle) DO NOTHING`)
    .bind(compte, cle, route, credits, reserve, quand.toISOString(), debutDuMois(quand), mois, debutDuJour(quand), jour,
      new Date(quand.getTime() - 3600_000).toISOString(), o.limiteHeure ?? SANS_PLAFOND).run();
  if (cree.meta.changes !== 1) {
    const meme = await lireAppel(db, compte, cle); // même clé arrivée entre-temps
    if (meme) return dejaVu(meme);
    if (o.limiteHeure !== undefined && (await appelsRecents(db, compte, o.routesLimite ?? [route], new Date(quand.getTime() - 3600_000))) >= o.limiteHeure) {
      return { etat: "limite-heure", limite: o.limiteHeure };
    }
    const m = await depenseMois(db, quand, o.routesMois);
    if (m + reserve > mois) return { etat: "plafond-organisation", depense: m };
    return { etat: "plafond-jour", depense: await depenseJour(db, compte, quand) };
  }
  const [debit] = await db.batch([
    db.prepare("UPDATE comptes SET solde = solde - ?2 WHERE id = ?1 AND solde >= ?2").bind(compte, credits),
    db.prepare("INSERT INTO mouvements (compte, cle, type, credits, motif, date) SELECT ?1, ?2, 'reserve', -?3, ?4, ?5 WHERE changes() = 1")
      .bind(compte, cle, credits, route, maintenant()),
  ]);
  const solde = (await compteParId(db, compte))?.solde ?? 0;
  if (debit.meta.changes !== 1) {
    await db.prepare("DELETE FROM appels WHERE compte = ?1 AND cle = ?2 AND etat = 'en_cours'").bind(compte, cle).run();
    return { etat: "insuffisant", solde, credits };
  }
  return { etat: "reserve", solde };
}

/**
 * Appel réussi : les crédits réservés restent débités ; coût réel et réponse gardés. Rend faux si l'appel n'était plus
 * en cours (expiré entre-temps) : rien n'est alors débité, voir noterReponseTardive.
 */
export async function terminer(db: D1Database, compte: string, cle: string, r: { modele: string; jetons: Jetons; cout: number; reponse: string }): Promise<boolean> {
  const fin = await db.prepare(`UPDATE appels SET etat = 'fait', modele = ?3, jetons_entree = ?4, jetons_sortie = ?5, cache_lecture = ?6, cache_ecriture = ?7,
    cout_usd = ?8, reponse = ?9 WHERE compte = ?1 AND cle = ?2 AND etat = 'en_cours'`)
    .bind(compte, cle, r.modele, r.jetons.entree, r.jetons.sortie, r.jetons.cacheLecture ?? 0, r.jetons.cacheEcriture ?? 0, r.cout, r.reponse).run();
  return fin.meta.changes === 1;
}

/** Appel long encore en cours (plan Replicate) : son suivi (identifiant de la prédiction) gardé dans `reponse`. */
export async function noterEnCours(db: D1Database, compte: string, cle: string, suivi: string): Promise<boolean> {
  const r = await db.prepare("UPDATE appels SET reponse = ?3 WHERE compte = ?1 AND cle = ?2 AND etat = 'en_cours'").bind(compte, cle, suivi).run();
  return r.meta.changes === 1;
}

/**
 * Réponse d'Anthropic arrivée après l'expiration de son appel (déjà remboursé, clé renommée) : le client ne paie rien,
 * mais ce qu'Anthropic a facturé remplace le coût prudent noté à l'expiration, dans la dépense du mois.
 */
export async function noterReponseTardive(db: D1Database, compte: string, cle: string, r: { modele: string; jetons: Jetons; cout: number }): Promise<void> {
  await db.prepare(`UPDATE appels SET cout_usd = ?3, modele = ?4, jetons_entree = ?5, jetons_sortie = ?6, cache_lecture = ?7, cache_ecriture = ?8,
    erreur = erreur || ' ; réponse arrivée après l''expiration, non facturée au client'
    WHERE rowid = (SELECT MAX(rowid) FROM appels WHERE compte = ?1 AND substr(cle, 1, length(?2) + 8) = ?2 || '#expire-' AND etat = 'echec')`)
    .bind(compte, cle, r.cout, r.modele, r.jetons.entree, r.jetons.sortie, r.jetons.cacheLecture ?? 0, r.jetons.cacheEcriture ?? 0).run();
}

/**
 * Appel échoué : crédits rendus une seule fois, même si le remboursement est demandé deux fois. `coutUsd` : ce
 * qu'Anthropic a facturé malgré l'échec (réponse coupée, par exemple), compté dans la dépense du mois.
 */
export async function rembourser(db: D1Database, compte: string, cle: string, erreur: string, coutUsd = 0): Promise<{ rembourse: boolean; solde: number }> {
  const [, ligne] = await db.batch([
    db.prepare("UPDATE appels SET etat = 'echec', erreur = ?3, cout_usd = ?4 WHERE compte = ?1 AND cle = ?2 AND etat = 'en_cours'").bind(compte, cle, erreur, coutUsd),
    db.prepare(`INSERT OR IGNORE INTO mouvements (compte, cle, type, credits, motif, date)
      SELECT compte, cle, 'remboursement', credits, ?3, ?4 FROM appels WHERE compte = ?1 AND cle = ?2 AND etat = 'echec'`).bind(compte, cle, erreur.slice(0, 200), maintenant()),
    db.prepare("UPDATE comptes SET solde = solde + (SELECT credits FROM appels WHERE compte = ?1 AND cle = ?2) WHERE id = ?1 AND changes() = 1").bind(compte, cle),
  ]);
  return { rembourse: ligne.meta.changes === 1, solde: (await compteParId(db, compte))?.solde ?? 0 };
}

const debutDuJour = (d: Date) => `${d.toISOString().slice(0, 10)}T00:00:00.000Z`;
const debutDuMois = (d: Date) => `${d.toISOString().slice(0, 7)}-01T00:00:00.000Z`;

/** Dépense (dollars) de toute l'organisation depuis le début du mois (UTC), appels en cours au pire : Claude, ou les routes données. */
export async function depenseMois(db: D1Database, quand = new Date(), routes?: readonly string[]): Promise<number> {
  const r = await db.prepare(`SELECT ${DEPENSE} AS total FROM appels WHERE date >= ?1 AND ${perimetreMois(routes)}`).bind(debutDuMois(quand)).first<{ total: number }>();
  return r?.total ?? 0;
}

export async function depenseJour(db: D1Database, compte: string, quand = new Date()): Promise<number> {
  const r = await db.prepare(`SELECT ${DEPENSE} AS total FROM appels WHERE compte = ?1 AND date >= ?2`).bind(compte, debutDuJour(quand)).first<{ total: number }>();
  return r?.total ?? 0;
}

/** Nombre d'appels d'un compte sur une route depuis `depuis` (limite de débit). */
export async function appelsRecents(db: D1Database, compte: string, routes: string | readonly string[], depuis: Date): Promise<number> {
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM appels WHERE compte = ?1 AND route IN (${liste(typeof routes === "string" ? [routes] : routes)}) AND date >= ?2`).bind(compte, depuis.toISOString()).first<{ n: number }>();
  return r?.n ?? 0;
}

/**
 * Appel échoué (crédits déjà rendus) : sa clé est libérée (renommée `<cle>#echec-<date>`, comme à l'expiration) pour
 * qu'un nouvel essai sous la même clé reparte de zéro. L'idempotence protège d'un double débit, pas d'un nouvel essai.
 */
export async function libererCleEchouee(db: D1Database, compte: string, cle: string, quand = new Date()): Promise<boolean> {
  const neuve = `${cle}#echec-${quand.toISOString()}`;
  const [a] = await db.batch([
    db.prepare("UPDATE appels SET cle = ?3 WHERE compte = ?1 AND cle = ?2 AND etat = 'echec'").bind(compte, cle, neuve),
    db.prepare("UPDATE mouvements SET cle = ?3 WHERE compte = ?1 AND cle = ?2 AND changes() = 1").bind(compte, cle, neuve),
  ]);
  return a.meta.changes === 1;
}

/** Somme du grand livre : doit toujours égaler le solde du compte (contrôle d'administration et tests). */
export async function sommeMouvements(db: D1Database, compte: string): Promise<number> {
  const r = await db.prepare("SELECT COALESCE(SUM(credits), 0) AS total FROM mouvements WHERE compte = ?1").bind(compte).first<{ total: number }>();
  return r?.total ?? 0;
}

/**
 * Appels restés « en_cours » plus de EXPIRATION_MIN minutes (Worker mort entre réservation et fin) : remboursés (leur
 * coût au pire gardé dans la dépense du mois), et
 * leur clé renommée (`<cle>#expire-<date>`) pour qu'un nouvel envoi avec la même clé reparte de zéro. `compte` absent :
 * tous les comptes (tâche planifiée).
 */
export async function expirer(db: D1Database, compte?: string, quand = new Date()): Promise<number> {
  const limite = new Date(quand.getTime() - EXPIRATION_MIN * 60_000).toISOString();
  const q = compte
    ? db.prepare("SELECT compte, cle, cout_reserve_usd FROM appels WHERE etat = 'en_cours' AND date < ?1 AND compte = ?2").bind(limite, compte)
    : db.prepare("SELECT compte, cle, cout_reserve_usd FROM appels WHERE etat = 'en_cours' AND date < ?1").bind(limite);
  const { results } = await q.all<{ compte: string; cle: string; cout_reserve_usd: number }>();
  let n = 0;
  for (const a of results) {
    // Anthropic a pu facturer l'appel : son coût au pire reste dans la dépense du mois (corrigé si la réponse arrive).
    const r = await rembourser(db, a.compte, a.cle, `expiré : pas de fin après ${EXPIRATION_MIN} minutes`, a.cout_reserve_usd);
    if (!r.rembourse) continue;
    const neuve = `${a.cle}#expire-${quand.toISOString()}`;
    await db.batch([
      db.prepare("UPDATE mouvements SET cle = ?3 WHERE compte = ?1 AND cle = ?2").bind(a.compte, a.cle, neuve),
      db.prepare("UPDATE appels SET cle = ?3 WHERE compte = ?1 AND cle = ?2 AND etat = 'echec'").bind(a.compte, a.cle, neuve),
    ]);
    n++;
  }
  return n;
}
