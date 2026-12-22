// Connexion par lien envoyé par mail, sans mot de passe. Jetons tirés au hasard (32 octets), seuls leurs condensés
// SHA-256 sont gardés en base. Lien : 15 minutes, usage unique. Session : 30 jours, portée par l'app (Bearer).
import { DUREE_LIEN_MIN, DUREE_SESSION_JOURS, type Env } from "./config";
import { offrirCredits } from "./forfaits";
import { compteParId, ouvrirCompte, type Compte } from "./grand-livre";
import { mailConnexion } from "./mails";
import type { LangueInterface } from "../../src/i18n/langue";

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const jetonNeuf = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const condense = async (jeton: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jeton)));
const dans = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,}$/i;

/**
 * Envoi du mail : `corps` en texte, `html` habillé à la charte (src/mails.ts), les deux envoyés ensemble. En local : écrit
 * dans la table mails (envoi simulé, texte seul). Ailleurs : Cloudflare Email Sending (binding EMAIL).
 */
export async function envoyerMail(env: Env, a: string, objet: string, corps: string, html?: string): Promise<void> {
  if (env.ENV === "local") {
    await env.DB.prepare("INSERT INTO mails (a, objet, corps, date) VALUES (?1, ?2, ?3, ?4)").bind(a, objet, corps, new Date().toISOString()).run();
    console.log(`[mail simulé] à ${a} : ${objet}`);
    return;
  }
  if (!env.EMAIL) throw new Error("envoi de mail impossible : binding EMAIL absent du service");
  await env.EMAIL.send({ from: { email: env.EXPEDITEUR_MAIL ?? "motionstudio@saasradar.fr", name: "MotionStudio" }, to: a, subject: objet, text: corps, ...(html ? { html } : {}) });
}

/** Réponse à toute demande de lien bien formée et dans les limites : la même pour une adresse invitée et pour une autre. */
export const MESSAGE_LIEN = "Si cette adresse peut se connecter à ce service, un lien de connexion part dans un instant.";

/**
 * Bêta fermée : l'adresse doit être dans la table invites. ÉCHEC FERMÉ : hors ENV=local, une variable absente (ou autre
 * chose que « non ») vaut bêta fermée ; l'ouverture demande BETA_FERMEE = « non », écrit en toutes lettres. En local
 * (développement, tests) : ouverte, sauf BETA_FERMEE = « oui ».
 */
export async function adresseInvitee(env: Env, email: string): Promise<boolean> {
  const fermee = env.ENV === "local" ? env.BETA_FERMEE === "oui" : env.BETA_FERMEE !== "non";
  if (!fermee) return true;
  return !!(await env.DB.prepare("SELECT 1 FROM invites WHERE email = ?1").bind(email.toLowerCase()).first());
}

// Limites de demande de lien : par adresse (3 par quart d'heure) et par IP (10 par heure). L'IP vient de l'en-tête
// cf-connecting-ip, que Cloudflare pose toujours en production. Sans lui (wrangler dev, appel direct), toutes les
// demandes partagent un seul compteur de repli, IP_INCONNUE, limité comme une IP : la limite ne saute jamais.
export const LIENS_PAR_ADRESSE = { nombre: 3, minutes: 15 };
export const LIENS_PAR_IP = { nombre: 10, minutes: 60 };
export const IP_INCONNUE = "inconnue";

/**
 * Rend faux (sans rien écrire ni envoyer) quand l'adresse ou l'IP a déjà trop demandé ; vrai sinon, y compris quand l'adresse
 * n'est pas invitée (alors aucun mail ne part). Comptage et insertion sont une
 * seule instruction (INSERT … SELECT … WHERE), donc tenus même quand les demandes arrivent ensemble.
 */
export async function demanderLien(env: Env, email: string, ip = "", langue: LangueInterface = "fr",
  differer?: (tache: Promise<unknown>) => void): Promise<boolean> {
  const adresse = email.toLowerCase();
  const origine = ip.trim() || IP_INCONNUE;
  const depuis = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const jeton = jetonNeuf();
  const insere = await env.DB.prepare(`INSERT INTO liens (condense, email, expire, cree, ip)
    SELECT ?1, ?2, ?3, ?4, ?5
    WHERE (SELECT COUNT(*) FROM liens WHERE email = ?2 AND cree >= ?6) < ?7
      AND (SELECT COUNT(*) FROM liens WHERE ip = ?5 AND cree >= ?8) < ?9`)
    .bind(await condense(jeton), adresse, dans(DUREE_LIEN_MIN), new Date().toISOString(), origine,
      depuis(LIENS_PAR_ADRESSE.minutes), LIENS_PAR_ADRESSE.nombre, depuis(LIENS_PAR_IP.minutes), LIENS_PAR_IP.nombre).run();
  if (insere.meta.changes !== 1) return false;
  // Adresse non invitée : la ligne compte dans les limites, aucun mail ne part, l'appelant répond comme pour un invité.
  // Vérification d'invitation et envoi passent après la réponse quand le Worker le permet (ctx.waitUntil) : la durée de
  // la réponse ne dit pas si l'adresse est invitée (retour du checker, 15/12).
  const tache = (async () => {
    if (!(await adresseInvitee(env, email))) return;
    const url = `${env.URL_APP ?? "motion-studio://connexion"}?jeton=${jeton}`;
    const mail = mailConnexion(langue, url);
    await envoyerMail(env, email, mail.objet, mail.texte, mail.html);
  })();
  if (differer) differer(tache.catch((e) => console.error(`mail de connexion non envoyé : ${(e as Error).message}`)));
  else await tache;
  return true;
}

/** Tâche planifiée : liens expirés depuis plus d'une heure (gardés jusque-là pour les limites), sessions expirées. */
export async function nettoyer(env: Env): Promise<void> {
  const ilYaUneHeure = new Date(Date.now() - 3600_000).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM liens WHERE expire < ?1").bind(ilYaUneHeure),
    env.DB.prepare("DELETE FROM sessions WHERE expire < ?1").bind(new Date().toISOString()),
    // Réponses de Claude gardées pour rejouer un appel (même clé) : effacées au bout de 7 jours, la ligne (coût, jetons) reste au grand livre.
    env.DB.prepare("UPDATE appels SET reponse = NULL WHERE reponse IS NOT NULL AND etat <> 'en_cours' AND date < ?1").bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
    env.DB.prepare("DELETE FROM mails WHERE date < ?1").bind(new Date(Date.now() - 7 * 86400_000).toISOString()),
  ]);
}

/** Lien valide, pas encore servi : ouvre le compte s'il n'existe pas et rend un jeton de session. */
export async function verifierLien(env: Env, jeton: string): Promise<{ session: string; compte: Compte } | null> {
  const c = await condense(jeton);
  const lien = await env.DB.prepare("UPDATE liens SET utilise = 1 WHERE condense = ?1 AND utilise = 0 AND expire > ?2 RETURNING email")
    .bind(c, new Date().toISOString()).first<{ email: string }>();
  if (!lien) return null;
  if (!(await adresseInvitee(env, lien.email))) return null; // invité retiré depuis l'envoi du lien
  const ouvert = await ouvrirCompte(env.DB, lien.email);
  // Crédits offerts (lot 1.3, décision 10) : une fois par compte, à la première connexion qui les trouve absents.
  const compte = (await offrirCredits(env, ouvert.id, lien.email)) ? (await compteParId(env.DB, ouvert.id))! : ouvert;
  const session = jetonNeuf();
  await env.DB.prepare("INSERT INTO sessions (condense, compte, expire, cree) VALUES (?1, ?2, ?3, ?4)")
    .bind(await condense(session), compte.id, dans(DUREE_SESSION_JOURS * 24 * 60), new Date().toISOString()).run();
  return { session, compte };
}

export async function compteDeLaSession(env: Env, requete: Request): Promise<Compte | null> {
  const jeton = /^Bearer\s+(\S+)$/i.exec(requete.headers.get("authorization") ?? "")?.[1];
  if (!jeton) return null;
  const s = await env.DB.prepare("SELECT compte FROM sessions WHERE condense = ?1 AND expire > ?2").bind(await condense(jeton), new Date().toISOString()).first<{ compte: string }>();
  return s ? compteParId(env.DB, s.compte) : null;
}
