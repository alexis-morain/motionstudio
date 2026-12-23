// Mandataire Anthropic du mode crédits. Pas un relais ouvert : une route = une action du moteur, le prompt est construit
// ici (src/prompts, le module du moteur), le modèle et le plafond de jetons sont ceux de la route, le client ne choisit
// qu'entre les modèles permis. Ordre : réconciliation des appels orphelins, rejeu d'un appel déjà fait, taille de
// l'entrée, réservation (plafonds du mois et du jour au coût au pire, puis crédits), appel, débit confirmé ou remboursement.
import { construirePrompt, ROUTES_CLAUDE, type Route } from "../../src/prompts";
import { appelerMessages, type ImageJointe, type ResultatMessages } from "../../src/claude/messages";
import { coutDe, identifiantModele } from "../../src/claude/prix";
import { niveauDuService } from "../../src/claude/niveaux";
import { estimerJetonsEntree, modeleDeLaRoute, REGLES_ROUTES } from "../../src/claude/routes";
import { ErreurClaude } from "../../src/claude/types";
import { CREDITS_PAR_ROUTE, creditsStoryboard, FORFAITS, IMAGE_MAX_BASE64, IMAGE_MAX_MO, plafondJour, plafondOrganisation, type Env } from "./config";
import { forfaitDuCompte, limitesDuForfait } from "./forfaits";
import { cibleDuree, lireDuree, type ChoixDuree } from "../../src/modeles";
import { compteParId, EXPIRATION_MIN, expirer, lireAppel, noterReponseTardive, rembourser, reserver, terminer, type Appel, type Compte } from "./grand-livre";

export const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json; charset=utf-8" } });
// `details` : les chiffres d'une erreur (crédits, solde, durées), pour que le studio écrive le message dans sa langue,
// d'après le code, sans montant en dollars (src/i18n/erreurs-service.ts) ; `message` reste pour les autres clients.
export const echec = (statut: number, code: string, message: string, details?: Record<string, unknown>) =>
  json({ erreur: details ? { code, message, details } : { code, message } }, statut);

const TYPES_IMAGES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const CLE = /^[A-Za-z0-9_-]{8,100}$/;

function reponseDejaFaite(a: Appel, solde: number) {
  if (a.etat === "echec") return echec(502, "anthropic", `cet appel a déjà échoué (${a.erreur ?? "raison inconnue"}) ; crédits rendus`);
  return json({
    texte: a.reponse ?? "", modele: a.modele, cout: a.cout_usd, rejoue: true, credits: { debites: a.credits, solde },
    jetons: { entree: a.jetons_entree, sortie: a.jetons_sortie, cacheLecture: a.cache_lecture, cacheEcriture: a.cache_ecriture },
  });
}

const MESSAGE_PLAFOND_ORGANISATION = (plafond: number) => `Le service a atteint son plafond de dépense Claude du mois (${plafond} $). Aucun crédit n'a été débité. Réessayez le mois prochain, ou passez en mode « clé API personnelle » dans les réglages.`;

export async function routeClaude(env: Env, compte: Compte, route: string, corps: unknown, f: typeof fetch): Promise<Response> {
  if (!(ROUTES_CLAUDE as readonly string[]).includes(route)) return echec(404, "route", `route inconnue : ${route}`);
  const r = route as Route;
  const regles = REGLES_ROUTES[r];
  const c = (corps ?? {}) as { donnees?: unknown; modele?: string; images?: ImageJointe[]; idempotence?: string };
  if (!c.donnees || typeof c.donnees !== "object") return echec(400, "requete", "données de la route manquantes");
  if (!CLE.test(String(c.idempotence ?? ""))) return echec(400, "requete", "clé d'idempotence manquante ou invalide");
  const images = Array.isArray(c.images) ? c.images : [];
  if (images.some((i) => !TYPES_IMAGES.has(i?.type) || typeof i.base64 !== "string")) return echec(400, "requete", "images invalides");
  let modeleCourt;
  try { modeleCourt = modeleDeLaRoute(r, niveauDuService(c.modele)); } catch (e) { return echec(400, "modele", (e as Error).message); }
  const modele = identifiantModele(modeleCourt);
  const cle = c.idempotence!;

  // Réconciliation : les appels de ce compte restés en cours (Worker mort) sont remboursés avant tout.
  await expirer(env.DB, compte.id);
  // Appel déjà vu (même clé) : rejoué tel quel, sans rien recompter.
  const deja = await lireAppel(env.DB, compte.id, cle);
  if (deja?.etat === "en_cours") return echec(409, "en-cours", "cet appel est déjà en cours");
  if (deja) return reponseDejaFaite(deja, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);

  // Entrée plafonnée par route : prompt construit ici, taille estimée (images comprises), refus avant tout débit.
  if (images.length > regles.maxImages) return echec(413, "trop-gros", `${images.length} image(s) : ${regles.maxImages} au plus pour la route ${r}.`);
  if (images.some((i) => i.base64.length > IMAGE_MAX_BASE64)) return echec(413, "trop-gros", `image de plus de ${IMAGE_MAX_MO} Mo : réduisez-la avant l'envoi.`);
  let prompt: string;
  try { prompt = construirePrompt(r, c.donnees as never, "jointes"); } catch (e) {
    // Message à nous : jamais le texte d'une exception JS au client ; la cause reste au journal du Worker.
    console.error(`données de la route ${r} invalides : ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    return echec(400, "requete", `Données invalides pour la route ${r} : vérifiez les données envoyées.`);
  }
  const entree = estimerJetonsEntree(prompt, images.length);
  if (entree > regles.maxEntree) {
    return echec(413, "trop-gros", `Demande trop longue pour la route ${r} : environ ${entree} jetons d'entrée estimés, ${regles.maxEntree} au plus. Raccourcissez le brief ou les textes.`);
  }
  // Coût au pire de cet appel, compté dans les plafonds tant qu'il est en cours.
  const pire = coutDe(modele, { entree, sortie: regles.maxJetons });
  let credits = CREDITS_PAR_ROUTE[r];
  // Storyboard (lot 1.3) : durée visée tenue par le forfait (refus avant tout débit), crédits selon la grille.
  if (r === "storyboard") {
    const o = ((c.donnees as { options?: { modele?: string; duree?: unknown } }).options ?? {});
    let duree: ChoixDuree;
    try { duree = lireDuree(o.duree); } catch (e) { return echec(400, "requete", (e as Error).message); }
    const [min, max] = cibleDuree(o.modele ?? "lancement", duree);
    const limites = limitesDuForfait((await forfaitDuCompte(env.DB, compte.id)).forfait);
    if (min > limites.dureeMaxSecondes) {
      return echec(403, "forfait", `Film de ${min} à ${max} s demandé : le forfait ${FORFAITS[limites.forfait]?.nom ?? limites.forfait} s'arrête à ${limites.dureeMaxSecondes} s. Choisissez une durée plus courte ou changez de forfait. Aucun crédit n'a été débité.`,
      { min, max, forfait: FORFAITS[limites.forfait]?.nom ?? limites.forfait, dureeMax: limites.dureeMaxSecondes });
    }
    credits = creditsStoryboard(duree === "auto" ? max : duree);
  }
  const plafond = plafondOrganisation(env);
  const res = await reserver(env.DB, compte.id, cle, r, credits, { coutReserve: pire, plafondMois: plafond, plafondJour: plafondJour(env) });
  if (res.etat === "rejoue") return reponseDejaFaite(res.appel, (await compteParId(env.DB, compte.id))?.solde ?? compte.solde);
  if (res.etat === "en_cours") return echec(409, "en-cours", "cet appel est déjà en cours");
  if (res.etat === "plafond-organisation") return echec(503, "plafond-organisation", MESSAGE_PLAFOND_ORGANISATION(plafond));
  if (res.etat === "plafond-jour") {
    return echec(429, "plafond-jour", `Plafond de dépense du jour atteint pour ce compte (${plafondJour(env)} $). Aucun crédit n'a été débité. Réessayez demain.`);
  }
  if (res.etat === "insuffisant") return echec(402, "credits", `Crédits insuffisants : ${res.credits} nécessaires, ${res.solde} restants.`, { credits: res.credits, solde: res.solde });

  const cleApi = env.ANTHROPIC_API_KEY ?? (env.ENV === "local" ? "local-sans-cle" : "");
  if (!cleApi) {
    await rembourser(env.DB, compte.id, cle, "clé Anthropic absente du service");
    return echec(503, "pas-ouvert", "Claude n'est pas configuré sur ce service (clé Anthropic absente) : utilise ta propre clé Anthropic (Réglages › Claude). Rien n'a été débité.");
  }
  let m: ResultatMessages | undefined;
  try {
    m = await appelerMessages({ cle: cleApi, url: env.ANTHROPIC_URL, modele, maxJetons: regles.maxJetons, prompt, images, fetch: f });
    // Réponse coupée au plafond de jetons : inutilisable. Le client est remboursé, le coût réel reste compté.
    if (m.arret === "max_tokens") throw new ErreurClaude(`réponse coupée au plafond de ${regles.maxJetons} jetons de sortie`, { code: "coupee" });
    if (!(await terminer(env.DB, compte.id, cle, { modele: m.modele, jetons: m.jetons, cout: m.cout, reponse: m.texte }))) {
      // Expiré pendant l'attente (déjà remboursé, clé libérée) : on ne rend pas le texte comme si de rien n'était.
      await noterReponseTardive(env.DB, compte.id, cle, { modele: m.modele, jetons: m.jetons, cout: m.cout });
      return echec(504, "expire", `La réponse de Claude est arrivée après l'expiration de l'appel (${EXPIRATION_MIN} minutes). Aucun crédit n'a été débité ; relancez la demande.`);
    }
    return json({ texte: m.texte, modele: m.modele, jetons: m.jetons, cout: m.cout, credits: { debites: credits, solde: res.solde } });
  } catch (e) {
    const message = String((e as Error).message ?? e);
    // Si Anthropic a répondu (usage connu), ce qu'il a facturé compte pour le plafond mensuel, pas pour le client.
    const { solde } = await rembourser(env.DB, compte.id, cle, message, m?.cout ?? 0);
    if (e instanceof ErreurClaude && e.code === "plafond-anthropic") {
      return echec(503, "plafond-organisation", `Le service a atteint son plafond de dépense Claude du mois. Aucun crédit n'a été débité (solde : ${solde}). Réessayez le mois prochain, ou passez en mode « clé API personnelle ».`, { solde });
    }
    return echec(502, "anthropic", `Claude n'a pas répondu (${message.slice(0, 200)}). Crédits rendus (solde : ${solde}).`, { solde, raison: message.slice(0, 200) });
  }
}
