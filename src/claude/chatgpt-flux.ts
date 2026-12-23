// Abonnement ChatGPT (lot F7), partie qui parle au système sans toucher au disque : écouteur de retour sur la boucle
// locale, connexion complète (navigateur, code, validation, enregistrement), jeton à jour (renouvelé sous verrou) et
// déconnexion. Le rangement des comptes est derrière `StockageChatgpt` : fichiers 0600 pour le moteur et la CLI
// (chatgpt-fichier.ts), safeStorage pour l'app de bureau (app/principal/chatgpt-app.ts). Jamais dans un navigateur.
// Import d'espace de noms : ce module est lié par index.ts, que des constructions pour navigateur peuvent traverser ; seul
// ecouter() (moteur, app) touche à node:http.
import * as http from "node:http";
import {
  adresseRetour, aLAbonnement, aleatoire, CLIENT_DYNAMIQUE, codeRefuse, creerPkce, echangerCode, lireDecouverte, lireRetour, renouveler, proche, revoquer,
  urlAutorisation, validerIdToken, PORT_RETOUR, CHEMIN_RETOUR, type Enregistrement,
} from "./chatgpt-commun";
import { ErreurClaude } from "./types";

export interface StockageChatgpt {
  /** Identifiant de l'hôte (urn:uuid:…) : créé au premier appel, puis gardé pour toujours. */
  hote(): Promise<string>;
  actif(): Promise<Enregistrement | null>;
  comptes(): Promise<Enregistrement[]>;
  /** Écrit (remplacement atomique) ; `actif` : en fait le compte actif. */
  enregistrer(e: Enregistrement, actif?: boolean): Promise<void>;
  /** Un seul renouvellement ou une seule connexion à la fois, entre processus. */
  verrou<T>(f: () => Promise<T>): Promise<T>;
}

type F = typeof fetch;
const PAGE = (titre: string, texte: string) => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>MotionStudio</title><body style="font:16px system-ui;max-width:32em;margin:15vh auto;padding:0 1em"><h1>${titre}</h1><p>${texte}</p></body></html>`;

export type Ecouteur = { port: number; adresse: string; retour: Promise<URL>; fermer: () => void };

/** Écouteur du retour du navigateur, lancé AVANT d'ouvrir le navigateur : 1455 de préférence, sinon un autre port libre. */
export async function ecouter(o: { port?: number; delaiMs?: number } = {}): Promise<Ecouteur> {
  let accepter!: (u: URL) => void; let refuser!: (e: Error) => void;
  const retour = new Promise<URL>((ok, ko) => { accepter = ok; refuser = ko; });
  retour.catch(() => {}); // refus gardé pour qui attend ; pas d'erreur non gérée si personne n'attend
  const lier = (port: number) => new Promise<{ s: http.Server; port: number }>((ok, ko) => {
    const s = http.createServer((req, rep) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      const hote = req.headers.host ?? "";
      if (req.method !== "GET" || u.pathname !== CHEMIN_RETOUR || !/^127\.0\.0\.1:\d+$/.test(hote)) { rep.writeHead(404).end(); return; }
      rep.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
      rep.end(PAGE("Connexion terminée", "Tu peux fermer cette page et revenir à MotionStudio."));
      accepter(u);
    });
    s.once("error", ko);
    s.listen(port, "127.0.0.1", () => ok({ s, port: (s.address() as { port: number }).port }));
  });
  let lie: { s: http.Server; port: number };
  try { lie = await lier(o.port ?? PORT_RETOUR); } catch (e) {
    if ((e as { code?: string }).code !== "EADDRINUSE" && (e as { code?: string }).code !== "EACCES") throw e;
    lie = await lier(0); // 1455 pris : un autre port, seul le port varie
  }
  const delai = setTimeout(() => refuser(new ErreurClaude("connexion à ChatGPT : pas de retour du navigateur, relance la connexion", { definitive: true, code: "chatgpt-delai" })), o.delaiMs ?? 5 * 60_000);
  const fermer = () => { clearTimeout(delai); lie.s.close(); lie.s.closeAllConnections?.(); };
  return { port: lie.port, adresse: adresseRetour(lie.port), retour, fermer };
}

const nonConnecte = () => new ErreurClaude("pas connecté à ChatGPT : ms connecter chatgpt (ou Réglages de l'app, « Continuer avec ChatGPT »)", { definitive: true, code: "chatgpt-session" });

export type ResultatConnexion = { compte: Enregistrement; premiere: boolean };

/**
 * Connexion complète. Sans `nouveau`, un compte déjà enregistré est reconnecté avec son client_id (pas de nouvel
 * enregistrement) ; `nouveau` en enregistre un autre. Le compte n'est actif qu'une fois l'identité et la portée validées.
 */
export async function connecter(o: {
  stockage: StockageChatgpt; ouvrir: (url: string) => void | Promise<void>; fetch?: F; nouveau?: boolean; port?: number; delaiMs?: number; maintenant?: () => number;
}): Promise<ResultatConnexion> {
  const f = o.fetch ?? fetch;
  const hoteId = await o.stockage.hote();
  const existant = o.nouveau ? null : await o.stockage.actif();
  // Une autorisation complète (écouteur, state, nonce, PKCE neufs) jusqu'aux jetons.
  const tentative = async (clientId: string) => {
    const ecouteur = await ecouter({ port: o.port, delaiMs: o.delaiMs });
    try {
      const { verifier, challenge } = await creerPkce();
      const state = aleatoire(24);
      const nonce = aleatoire(24);
      await o.ouvrir(urlAutorisation({
        clientId, redirect: ecouteur.adresse, state, nonce, challenge, hoteId,
        ...(existant?.id_token_indice ? { idTokenHint: existant.id_token_indice } : {}), ...(existant?.email ? { loginHint: existant.email } : {}),
      }));
      const retour = lireRetour(await ecouteur.retour, { state, clientId });
      const emis = clientId === CLIENT_DYNAMIQUE ? retour.clientId! : clientId;
      try {
        return { emis, nonce, jetons: await echangerCode({ clientId: emis, code: retour.code, verifier, redirect: ecouteur.adresse, fetch: f, maintenant: o.maintenant?.() }) };
      } catch (e) { throw Object.assign(e as object, { emis }); }
    } finally { ecouteur.fermer(); }
  };
  let r: Awaited<ReturnType<typeof tentative>>;
  try { r = await tentative(existant?.client_id ?? CLIENT_DYNAMIQUE); }
  catch (e) {
    // Code refusé : un nouvel essai, avec le client déjà émis (pas de second enregistrement), comme le demande OpenAI.
    const emis = (e as { emis?: string }).emis;
    if (!codeRefuse(e) || !emis) throw e;
    r = await tentative(emis);
  }
  const { emis, nonce, jetons } = r;
  {
    const { d, jwks } = await lireDecouverte(f);
    const id = await validerIdToken(jetons.id_token, { jwks, issuer: d.issuer, clientId: emis, nonce, maintenant: o.maintenant?.() });
    if (existant && existant.subject !== id.sub) throw new ErreurClaude("ChatGPT a rendu un autre compte que celui enregistré : connecte-toi avec le même compte, ou ajoute-en un autre (--nouveau)", { definitive: true, code: "chatgpt-compte" });
    if (!aLAbonnement(jetons.scopes)) {
      throw new ErreurClaude("abonnement ChatGPT non autorisé : tu t'es connecté, mais tu n'as pas accepté que MotionStudio utilise ton abonnement. Relance la connexion et accepte, ou utilise une clé API.", { definitive: true, code: "chatgpt-non-autorise" });
    }
    const compte: Enregistrement = {
      email: typeof id.email === "string" ? id.email : existant?.email, issuer: d.issuer, subject: id.sub, client_id: emis, ext_agent_host_id: hoteId,
      jetons, id_token_indice: jetons.id_token, accueil_vu: existant?.accueil_vu,
    };
    await o.stockage.enregistrer(compte, true);
    return { compte, premiere: !compte.accueil_vu };
  }
}

/** Le message de première connexion a été montré : il ne l'est plus. */
export async function accueilVu(stockage: StockageChatgpt): Promise<void> {
  const c = await stockage.actif();
  if (c && !c.accueil_vu) await stockage.enregistrer({ ...c, accueil_vu: true }, true);
}

/**
 * Access token à jour du compte actif. Renouvelé près de l'expiration (ou, `rejete`, après un refus de l'API), sous
 * verrou : un autre processus qui vient de le faire est relu au lieu d'être refait (le refresh token tourne).
 */
export async function jetonActuel(stockage: StockageChatgpt, o: { fetch?: F; maintenant?: () => number; rejete?: boolean } = {}): Promise<string> {
  const maintenant = () => o.maintenant?.() ?? Date.now();
  const c = await stockage.actif();
  if (!c?.jetons) throw nonConnecte();
  if (!o.rejete && !proche(c.jetons, maintenant())) return c.jetons.access_token;
  const vu = c.jetons.access_token;
  return stockage.verrou(async () => {
    const c2 = await stockage.actif();
    if (!c2?.jetons) throw nonConnecte();
    // Renouvelé entre-temps par un autre processus : on prend le sien.
    if (o.rejete ? c2.jetons.access_token !== vu : !proche(c2.jetons, maintenant())) return c2.jetons.access_token;
    try {
      const jetons = await renouveler({ clientId: c2.client_id, jetons: c2.jetons, fetch: o.fetch, maintenant: maintenant() });
      await stockage.enregistrer({ ...c2, jetons, id_token_indice: jetons.id_token || c2.id_token_indice }, true);
      return jetons.access_token;
    } catch (e) {
      // Session perdue (refresh inutilisable, client inconnu) : jetons effacés, client et hôte gardés. Réseau : rien n'est effacé.
      if (e instanceof ErreurClaude && e.definitive) await stockage.enregistrer({ ...c2, jetons: null }, true);
      throw e;
    }
  });
}

/** Déconnexion : révocation du refresh token, puis effacement local ; client_id et hôte restent. */
export async function deconnecter(o: { stockage: StockageChatgpt; fetch?: F; essais?: number; attente?: number }): Promise<{ revoque: boolean; avaitCompte: boolean }> {
  const c = await o.stockage.actif();
  if (!c?.jetons) return { revoque: true, avaitCompte: false };
  const revoque = await revoquer({ clientId: c.client_id, jetons: c.jetons, fetch: o.fetch, essais: o.essais, attente: o.attente });
  await o.stockage.enregistrer({ ...c, jetons: null, id_token_indice: undefined }, true);
  return { revoque, avaitCompte: true };
}
