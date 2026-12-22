// Service Motion-Studio sur Cloudflare Workers (lot 0.2) : comptes, connexion par lien, crédits, mandataire Anthropic.
//   POST /v1/beta                 {email, systeme, usage, langue}   demande d'invitation (page publique, CORS)
//   POST /v1/connexion            {email}        envoie le lien de connexion
//   POST /v1/connexion/verifier   {jeton}        rend un jeton de session
//   GET  /v1/compte               (session)      email, solde, dépense du jour, forfait
//   GET  /v1/forfait              (session)      forfait, limites, jeton signé (src/forfaits.ts, lot 1.3)
//   POST /v1/claude/:route        (session)      {donnees, modele, images, idempotence} → {texte, modele, jetons, cout, credits}
//   /v1/projets…                  (session)      sauvegarde R2 des projets web (src/projets.ts, lot W3)
//   GET  /v1/voix-modeles/<fichier>  (public)    modèles des voix gratuites Piper, par plages, depuis R2 (src/voix-modeles.ts, lot 0.6)
//   GET|POST /v1/voix, POST /v1/transcrire (session)  voix ElevenLabs ou MeloTTS, transcription de repli (src/voix.ts, lot W6)
//   POST /v1/musique, /v1/images, /v1/plans, GET /v1/plans/:cle (session)  médias générés : Lyria et images par
//                                 l'API Gemini, plans Seedance par Replicate (src/medias.ts, lot 0.5)
//   POST /v1/etude, /v1/etude/visite, GET /v1/etude/:id/:chemin (session)  étude d'un site et visite filmée par Browser
//                                                Run (src/etude.ts, lot W5)
//   POST /v1/reference, GET /v1/reference/:id/reference.mp4 (session)  film de référence par lien : yt-dlp dans un conteneur
//                                                Cloudflare, vidéo gardée 24 h en R2 (src/reference.ts, lot W8)
//   GET  /v1/grille               (public)       grille de prix provisoire et état du paiement (src/stripe.ts, lots 1.1 et 1.2)
//   /v1/stripe/etat|checkout|changer|portail (session), /v1/stripe/webhook (signé)   paiement par Stripe (src/stripe.ts, lot 1.2)
//   /v1/partages…                 (session)      films partagés et dossiers de travail envoyés (src/partages.ts, lot 1.5)
//   GET  /p/:id, /p/:id/film.mp4  (public)       page de lecture d'un film partagé
//   Cron toutes les 10 minutes     appels orphelins remboursés, liens et sessions expirés supprimés, projets et envois purgés
import { avecCors, enTetesCors, routeBeta, TAILLE_MAX_BETA } from "./beta";
import { routeClaude, echec, json } from "./claude";
import { APPAREIL_OUBLI_JOURS, APPAREILS_MAX, FORFAITS, TAILLE_MAX_REQUETE, type Env } from "./config";
import { enregistrerAppareil, forfaitDuCompte, jetonDuCompte } from "./forfaits";
import { verifierPreuve } from "../../src/forfait/appareil";
import { clePubliqueDe } from "../../src/forfait/jeton";
import { compteDeLaSession, demanderLien, EMAIL, MESSAGE_LIEN, nettoyer, verifierLien } from "./connexion";
import { MESSAGE_CLE_API, porteUneCleApi } from "./cle-api";
import { ipDuClient } from "./ip-client";
import { depenseJour, expirer } from "./grand-livre";
import { corsProjets, purgerProjets, routeProjets } from "./projets";
import { routeListeVoix, routeTranscrire, routeVoix } from "./voix";
import { routeVoixModeles } from "./voix-modeles";
import { purgerEnvois, routePartages, routePublique } from "./partages";
import { routeGrille, routesStripeSession, routeWebhook } from "./stripe";
import { purgerMedias, routeImages, routeMusique, routePlan, routeSuiviPlan, TAILLE_MAX_DEMANDE_MEDIA } from "./medias";
import { ouvrirBrowserRun, purgerEtudes, routeEtude, routeFichierEtude, routeVisite, type OuvrirNavigateur } from "./etude";
import { routeFichierReference, routeReference, telechargerParConteneur, type Telecharger } from "./reference";

async function lireCorps(req: Request): Promise<unknown> {
  const taille = Number(req.headers.get("content-length") ?? 0);
  if (taille > TAILLE_MAX_REQUETE) throw new Error("requête trop grosse");
  const texte = await req.text();
  if (texte.length > TAILLE_MAX_REQUETE) throw new Error("requête trop grosse");
  return texte ? JSON.parse(texte) : {};
}

async function reponseForfait(env: Env, compte: string, req: Request): Promise<Response> {
  // Appareil (retour du checker, point 3) : clé publique, date et preuve de possession ; enregistré, borné par compte.
  const appareil = await verifierPreuve(req.headers);
  if (!appareil) return echec(400, "appareil", "clé d'appareil absente ou preuve invalide (en-têtes x-appareil, x-appareil-date, x-appareil-preuve ; horloge à 5 minutes près)");
  if (!env.FORFAIT_CLE_PRIVEE) return echec(503, "configuration", "jetons de forfait indisponibles (clé de signature absente du service)");
  if (!(await enregistrerAppareil(env.DB, compte, appareil))) {
    return echec(403, "appareils", `${APPAREILS_MAX} appareils au plus par compte : un appareil inutilisé depuis ${APPAREIL_OUBLI_JOURS} jours libère sa place.`);
  }
  const j = await jetonDuCompte(env, compte, appareil);
  if (!j) return echec(503, "configuration", "jetons de forfait indisponibles (clé de signature absente du service)");
  return json({
    forfait: j.forfait.forfait, nom: FORFAITS[j.forfait.forfait].nom, jusqua: j.forfait.jusqua, limites: j.limites, jeton: j.jeton, expire: j.expire,
    // Studio web de développement seulement : en production, la clé publique est figée dans l'app et le studio.
    ...(env.ENV === "local" ? { clePublique: await clePubliqueDe(env.FORFAIT_CLE_PRIVEE!) } : {}),
  });
}

/**
 * `fetch` : celui qui joint Anthropic, ElevenLabs et les fichiers des sites étudiés ; `ouvrirNavigateur` : Browser Run
 * (remplacés dans les tests : faux services, Chromium de Playwright).
 */
export function creerService(f: typeof fetch = (...a) => fetch(...a), o: { ouvrirNavigateur?: OuvrirNavigateur; telechargerReference?: Telecharger } = {}) {
  const ouvrir = o.ouvrirNavigateur ?? ouvrirBrowserRun;
  const telechargerReference = o.telechargerReference ?? telechargerParConteneur;
  const service = {
    async fetch(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/v1/") && porteUneCleApi(req.headers)) return echec(400, "cle-api", MESSAGE_CLE_API);
      if (url.pathname === "/v1/beta" && (req.method === "POST" || req.method === "OPTIONS")) {
        // Corps lu ici avec sa propre limite (8 Ko), l'en-tête content-length pouvant manquer.
        let corps: unknown = {};
        if (req.method === "POST") {
          const texte = Number(req.headers.get("content-length") ?? 0) > TAILLE_MAX_BETA ? null : await req.text();
          const cors = enTetesCors(env, req);
          if (texte === null || texte.length > TAILLE_MAX_BETA) return avecCors(echec(413, "requete", "demande trop longue"), cors);
          try { corps = texte ? JSON.parse(texte) : {}; } catch { return avecCors(echec(400, "requete", "JSON illisible"), cors); }
        }
        return routeBeta(env, req, corps);
      }
      // Modèles des voix gratuites (lot 0.6) : fichiers publics, sans session, servis par plages depuis R2.
      const modelesVoix = await routeVoixModeles(env, req, url.pathname);
      if (modelesVoix) return modelesVoix;
      // Page publique d'un film partagé (lot 1.5) : sans session.
      if (url.pathname.startsWith("/p/")) return (await routePublique(env, req, url.pathname)) ?? new Response("introuvable", { status: 404 });
      // Partages (lot 1.5) : corps binaire, lu par la route avec sa propre limite.
      if (url.pathname.startsWith("/v1/partages")) {
        const compteE = await compteDeLaSession(env, req);
        if (!compteE) return echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail.");
        return (await routePartages(env, req, compteE.id, url.pathname)) ?? echec(404, "route", "adresse inconnue");
      }
      // Sauvegarde des projets web (lot W3) : appelée par le studio web, éventuellement d'une autre origine.
      if (url.pathname.startsWith("/v1/projets")) {
        const cors = corsProjets(env, req);
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteP = await compteDeLaSession(env, req);
        if (!compteP) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        return avecCors((await routeProjets(env, req, compteP.id, url.pathname)) ?? echec(404, "route", "adresse inconnue"), cors);
      }
      // Voix et transcription (lot W6) : appelées par le studio web, éventuellement d'une autre origine.
      if (url.pathname === "/v1/voix" || url.pathname === "/v1/transcrire") {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteV = await compteDeLaSession(env, req);
        if (!compteV) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        if (url.pathname === "/v1/transcrire") return avecCors(req.method === "POST" ? await routeTranscrire(env, compteV, req) : echec(405, "methode", "POST attendu"), cors);
        if (req.method === "GET") return avecCors(await routeListeVoix(env, f), cors);
        if (req.method !== "POST") return avecCors(echec(405, "methode", "GET ou POST attendu"), cors);
        let corpsV: unknown;
        try { corpsV = await lireCorps(req); } catch (e) { return avecCors(echec(400, "requete", String((e as Error).message)), cors); }
        return avecCors(await routeVoix(env, compteV, corpsV, f), cors);
      }
      // Médias générés (lot 0.5) : musique, images, plans ; appelés par le moteur et le studio web (CORS).
      if (url.pathname === "/v1/musique" || url.pathname === "/v1/images" || url.pathname === "/v1/plans" || url.pathname.startsWith("/v1/plans/")) {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteM = await compteDeLaSession(env, req);
        if (!compteM) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        const suivi = /^\/v1\/plans\/([^/]+)$/.exec(url.pathname)?.[1];
        if (suivi) {
          let cle: string;
          try { cle = decodeURIComponent(suivi); } catch { return avecCors(echec(400, "requete", "clé invalide"), cors); }
          return avecCors(req.method === "GET" ? await routeSuiviPlan(env, compteM, cle, f) : echec(405, "methode", "GET attendu"), cors);
        }
        if (req.method !== "POST") return avecCors(echec(405, "methode", "POST attendu"), cors);
        // Entrée bornée : un prompt et quelques champs, rien de plus (16 Ko).
        const texte = Number(req.headers.get("content-length") ?? 0) > TAILLE_MAX_DEMANDE_MEDIA ? null : await req.text();
        if (texte === null || texte.length > TAILLE_MAX_DEMANDE_MEDIA) return avecCors(echec(413, "trop-gros", `demande de plus de ${TAILLE_MAX_DEMANDE_MEDIA / 1024} Ko`), cors);
        let corpsM: unknown;
        try { corpsM = texte ? JSON.parse(texte) : {}; } catch { return avecCors(echec(400, "requete", "JSON illisible"), cors); }
        const route = url.pathname === "/v1/musique" ? routeMusique : url.pathname === "/v1/images" ? routeImages : routePlan;
        return avecCors(await route(env, compteM, corpsM, f), cors);
      }
      // Étude d'un site par Browser Run (lot W5) : appelée par le studio web, d'une autre origine.
      if (url.pathname === "/v1/etude" || url.pathname.startsWith("/v1/etude/")) {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteE = await compteDeLaSession(env, req);
        if (!compteE) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        if (url.pathname === "/v1/etude" || url.pathname === "/v1/etude/visite") {
          if (req.method !== "POST") return avecCors(echec(405, "methode", "POST attendu"), cors);
          let corpsE: unknown;
          try { corpsE = await lireCorps(req); } catch (e) { return avecCors(echec(400, "requete", String((e as Error).message)), cors); }
          return avecCors(url.pathname === "/v1/etude" ? await routeEtude(env, compteE, corpsE, ouvrir, f) : await routeVisite(env, compteE, corpsE, ouvrir, f), cors);
        }
        const [, , , id, ...reste] = url.pathname.split("/");
        if (req.method !== "GET") return avecCors(echec(405, "methode", "GET attendu"), cors);
        let idE: string, cheminE: string;
        try { idE = decodeURIComponent(id ?? ""); cheminE = reste.map(decodeURIComponent).join("/"); } catch { return avecCors(echec(400, "requete", "fichier d'étude invalide"), cors); }
        return avecCors(await routeFichierEtude(env, compteE, idE, cheminE), cors);
      }
      // Film de référence par lien (lot W8) : appelé par le studio web, d'une autre origine.
      if (url.pathname === "/v1/reference" || url.pathname.startsWith("/v1/reference/")) {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteR = await compteDeLaSession(env, req);
        if (!compteR) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        if (url.pathname === "/v1/reference") {
          if (req.method !== "POST") return avecCors(echec(405, "methode", "POST attendu"), cors);
          let corpsR: unknown;
          try { corpsR = await lireCorps(req); } catch (e) { return avecCors(echec(400, "requete", String((e as Error).message)), cors); }
          return avecCors(await routeReference(env, compteR, corpsR, telechargerReference), cors);
        }
        const [, , , idR, fichierR] = url.pathname.split("/");
        if (req.method !== "GET") return avecCors(echec(405, "methode", "GET attendu"), cors);
        return avecCors(await routeFichierReference(env, compteR, decodeURIComponent(idR ?? ""), fichierR ?? ""), cors);
      }
      // Grille de prix provisoire (lot 1.1) : publique, lue par les pages et le studio.
      if (url.pathname === "/v1/grille") {
        if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" } });
        return req.method === "GET" ? routeGrille(env) : echec(405, "methode", "GET attendu");
      }
      // Webhook Stripe (lot 1.2) : sans session, authentifié par la signature de l'événement.
      if (url.pathname === "/v1/stripe/webhook") return req.method === "POST" ? routeWebhook(env, req) : echec(405, "methode", "POST attendu");
      // Paiement par Stripe (lot 1.2) : appelé par le studio local (par le moteur) et par le studio web (CORS).
      if (url.pathname.startsWith("/v1/stripe/")) {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        const compteS = await compteDeLaSession(env, req);
        if (!compteS) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        let corpsS: unknown = {};
        if (req.method === "POST") { try { corpsS = await lireCorps(req); } catch (e) { return avecCors(echec(400, "requete", String((e as Error).message)), cors); } }
        return avecCors((await routesStripeSession(env, req, compteS, url.pathname, corpsS, f)) ?? echec(404, "route", "adresse inconnue"), cors);
      }
      // Jeton de forfait (lot 1.3) : lu par l'app et par le studio web, éventuellement d'une autre origine (CORS).
      if (url.pathname === "/v1/forfait") {
        const cors = corsProjets(env, req);
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        if (req.method !== "GET") return avecCors(echec(405, "methode", "méthode refusée"), cors);
        const compteF = await compteDeLaSession(env, req);
        if (!compteF) return avecCors(echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail."), cors);
        return avecCors(await reponseForfait(env, compteF.id, req), cors);
      }
      // Routes Claude, compte et connexion (lot W7) : appelées par le studio web, d'une autre origine que le service.
      // Connexion (lien reçu par mail) aussi : le studio web la fait lui-même.
      if (url.pathname.startsWith("/v1/claude/") || url.pathname === "/v1/compte" || url.pathname === "/v1/connexion" || url.pathname === "/v1/connexion/verifier") {
        const cors = { ...corsProjets(env, req) };
        if (cors["access-control-allow-methods"]) cors["access-control-allow-methods"] = "GET, POST, OPTIONS";
        if (req.method === "OPTIONS") return new Response(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
        return avecCors(await service.routesSession(req, env, url, ctx), cors);
      }
      return service.routesSession(req, env, url, ctx);
    },
    async routesSession(req: Request, env: Env, url: URL, ctx?: ExecutionContext): Promise<Response> {
      let corps: unknown = {};
      if (req.method === "POST") {
        try { corps = await lireCorps(req); } catch (e) { return echec(400, "requete", String((e as Error).message)); }
      }
      const c = corps as Record<string, unknown>;
      if (req.method === "POST" && url.pathname === "/v1/connexion") {
        if (typeof c.email !== "string") return echec(400, "email", "adresse mail invalide");
        const email = c.email.trim();
        if (!EMAIL.test(email)) return echec(400, "email", "adresse mail invalide");
        // Les limites (par adresse et par IP) jouent AVANT l'invitation, et la réponse est la même pour une adresse invitée ou
        // non : rien ne permet de savoir qui est invité (le mail ne part qu'aux invités, dans demanderLien).
        if (!(await demanderLien(env, email, ipDuClient(env, req), c.langue === "en" ? "en" : "fr", ctx ? (t) => ctx.waitUntil(t) : undefined))) {
          return echec(429, "trop-de-demandes", "Trop de demandes de lien : attendez un quart d'heure avant d'en redemander un.");
        }
        return json({ ok: true, message: MESSAGE_LIEN });
      }
      if (req.method === "POST" && url.pathname === "/v1/connexion/verifier") {
        const r = await verifierLien(env, String(c.jeton ?? ""));
        if (!r) return echec(401, "lien", "lien expiré ou déjà utilisé : demandez-en un nouveau");
        return json({ session: r.session, email: r.compte.email, solde: r.compte.solde });
      }
      const compte = await compteDeLaSession(env, req);
      if (!compte) return echec(401, "session", "Session expirée ou absente : reconnectez-vous par le lien reçu par mail.");
      if (req.method === "GET" && url.pathname === "/v1/compte") {
        return json({ email: compte.email, solde: compte.solde, depenseJour: await depenseJour(env.DB, compte.id), forfait: (await forfaitDuCompte(env.DB, compte.id)).forfait });
      }
      const route = /^\/v1\/claude\/([a-z]+)$/.exec(url.pathname)?.[1];
      if (req.method === "POST" && route) return routeClaude(env, compte, route, corps, f);
      return echec(404, "route", "adresse inconnue");
    },
    // Tâche planifiée (Cron, wrangler.jsonc) : appels orphelins remboursés, liens et sessions expirés supprimés.
    async scheduled(_c: ScheduledController, env: Env): Promise<void> {
      const n = await expirer(env.DB);
      if (n) console.log(`${n} appel(s) resté(s) en cours remboursé(s)`);
      await nettoyer(env);
      const purges = await purgerProjets(env);
      if (purges) console.log(`${purges} fichier(s) de projets supprimés purgé(s) de R2`);
      const envois = await purgerEnvois(env);
      if (envois) console.log(`${envois} envoi(s) expiré(s) purgé(s) de R2`);
      const medias = await purgerMedias(env);
      if (medias) console.log(`${medias} média(s) généré(s) de plus de 24 h purgé(s) de R2`);
      const etudes = await purgerEtudes(env);
      if (etudes) console.log(`${etudes} fichier(s) d'étude de plus de 24 h purgé(s) de R2`);
    },
  };
  return service;
}

export default creerService();
