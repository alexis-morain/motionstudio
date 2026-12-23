// Branche « chatgpt » (lot F7) : l'abonnement ChatGPT de l'utilisateur (Plus, Pro) par la voie officielle « Sign in with
// ChatGPT, ChatGPT plan usage ». Le moteur appelle POST /v1/responses en flux ; le coût est noté 0, « compris dans
// l'abonnement » (indicatif comme Claude Code, jamais compté dans un plafond). Les modèles sont ceux du compte (GET /models,
// visibility « list ») : l'utilisateur choisit standard et fort, sinon le premier listé pour les deux.
//   MS_CLAUDE=chatgpt  [MS_MODELE_STANDARD] [MS_MODELE_FORT] [MS_MODELE_<ROUTE>]
// Les jetons viennent du dossier du moteur (chatgpt-fichier.ts) ou, dans l'app de bureau, du processus principal qui
// les garde chiffrés (pont local MS_BUREAU) : le moteur n'a alors jamais le refresh token.
import { construirePrompt, ROUTES_CLAUDE, type Route } from "../prompts";
import { appelerResponses, FOURNISSEUR_CHATGPT, listerModeles, type ImageData, type ModeleChatgpt } from "./chatgpt-commun";
import { jetonActuel } from "./chatgpt-flux";
import { dossierChatgpt, stockageFichier } from "./chatgpt-fichier";
import { modeleDeLaRoute, REGLES_ROUTES } from "./routes";
import { ErreurClaude, type Claude, type Niveau } from "./types";
import type { ImagesDeRoute } from "./worker-commun";

type Env = Record<string, string | undefined>;
export type ConfigChatgpt = { standard?: string; fort?: string; parRoute?: Partial<Record<Route, string>> };
export type JetonChatgpt = (rejete?: boolean) => Promise<string>;
export type OptionsChatgpt = { fetch?: typeof fetch; images?: ImagesDeRoute; attente?: number; attendre?: (ms: number) => Promise<void> };

export function lireConfigChatgpt(env: Env = process.env): ConfigChatgpt {
  const parRoute: Partial<Record<Route, string>> = {};
  for (const r of ROUTES_CLAUDE) { const m = env[`MS_MODELE_${r.toUpperCase()}`]; if (m) parRoute[r] = m; }
  return {
    ...(env.MS_MODELE_STANDARD ? { standard: env.MS_MODELE_STANDARD } : {}), ...(env.MS_MODELE_FORT ? { fort: env.MS_MODELE_FORT } : {}),
    ...(Object.keys(parRoute).length ? { parRoute } : {}),
  };
}

export function claudeChatgpt(config: ConfigChatgpt, jeton: JetonChatgpt, o: OptionsChatgpt = {}): Claude {
  let liste: Promise<ModeleChatgpt[]> | null = null;
  const modelesDuCompte = () => (liste ??= jeton().then((t) => listerModeles(t, o.fetch)).catch((e) => { liste = null; throw e; }));
  const AUTRE: Record<Niveau, Niveau> = { standard: "fort", fort: "standard" };
  const modeleDe = async (route: Route, niveau: Niveau): Promise<string> => {
    const choisi = config.parRoute?.[route] || config[niveau] || config[AUTRE[niveau]];
    if (choisi) return choisi;
    const premier = (await modelesDuCompte())[0];
    if (!premier) throw new ErreurClaude("ton compte ChatGPT ne propose aucun modèle pour cet usage : choisis-en un (MS_MODELE_STANDARD)", { definitive: true, code: "modele-absent" });
    return premier.slug;
  };
  return {
    branche: "chatgpt",
    // Vision oui, JSON libre (extraireJson suffit, pas de text.format), contexte inconnu : tout passe.
    async capacites(route) { return { statut: "ok", maxJetons: REGLES_ROUTES[route].maxJetons }; },
    async designation(route, niveau = "standard") { return `${await modeleDe(route, niveau)} (ChatGPT)`; },
    async appeler(route, donnees, opt = {}) {
      if (!ROUTES_CLAUDE.includes(route)) throw new ErreurClaude(`route inconnue : ${route}`, { definitive: true, code: "route" });
      const modele = await modeleDe(route, modeleDeLaRoute(route, opt.modele));
      const images: ImageData[] = o.images ? await o.images(route, donnees) : [];
      const r = await appelerResponses({
        jeton: (forcer) => jeton(forcer), modele, prompt: construirePrompt(route, donnees, "jointes"), images,
        fetch: o.fetch, attente: o.attente, attendre: o.attendre,
      });
      return { texte: r.texte, modele: r.modele, jetons: r.jetons, cout: 0, coutConnu: true, fournisseur: FOURNISSEUR_CHATGPT };
    },
  };
}

/** Access token par le pont de l'app de bureau (MS_BUREAU) ou par le dossier du moteur. */
export function jetonDeEnv(env: Env = process.env, f: typeof fetch = fetch): JetonChatgpt {
  if (env.MS_CHATGPT_PONT === "1" && env.MS_BUREAU && env.MS_BUREAU_JETON) {
    const url = new URL("/chatgpt/jeton", env.MS_BUREAU);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw new Error("pont de l'app refusé : adresse non locale");
    return async (rejete) => {
      const r = await f(`${url.toString()}${rejete ? "?rejete=1" : ""}`, { headers: { "x-ms-bureau": env.MS_BUREAU_JETON! }, redirect: "error" });
      const j = await r.json().catch(() => null) as { access_token?: string; erreur?: string } | null;
      if (!r.ok || !j?.access_token) throw new ErreurClaude(j?.erreur ?? "pas connecté à ChatGPT : Réglages de l'app, « Continuer avec ChatGPT »", { definitive: true, code: "chatgpt-session" });
      return j.access_token;
    };
  }
  const stockage = stockageFichier(dossierChatgpt(env));
  return (rejete) => jetonActuel(stockage, { fetch: f === fetch ? undefined : f, rejete });
}

export function claudeChatgptDeEnv(env: Env = process.env, options: OptionsChatgpt = {}): Claude {
  return claudeChatgpt(lireConfigChatgpt(env), jetonDeEnv(env, options.fetch), options);
}

/** « Tester la connexion » : un appel minuscule ; rend réponse, modèle et coût (0, compris dans l'abonnement). */
export async function testerChatgpt(config: ConfigChatgpt, jeton: JetonChatgpt, o: OptionsChatgpt = {}) {
  const modeles = config.standard || config.fort ? [] : await listerModeles(await jeton(), o.fetch);
  const modele = config.standard || config.fort || modeles[0]?.slug;
  if (!modele) throw new ErreurClaude("ton compte ChatGPT ne propose aucun modèle : choisis-en un (MS_MODELE_STANDARD)", { definitive: true, code: "modele-absent" });
  const r = await appelerResponses({ jeton: (x) => jeton(x), modele, prompt: "Réponds par le seul mot : ok", fetch: o.fetch, attente: o.attente, attendre: o.attendre, essais: 1 });
  return { texte: r.texte, modele: r.modele, fournisseur: FOURNISSEUR_CHATGPT, jetons: r.jetons, cout: 0, connu: true };
}
