// Branche « clé personnelle », sans disque ni process.env : partagée par le moteur (cle.ts, clé de MS_CLE_ANTHROPIC
// ou du trousseau, images lues sur le disque) et par le studio web (lot W7, plan 11.5 : clé gardée dans le navigateur,
// appel direct d'Anthropic depuis la page avec l'en-tête `anthropic-dangerous-direct-browser-access`, images lues dans
// OPFS). Le prompt est construit sur place (il est à ce client de toute façon). La clé ne part qu'à Anthropic.
import { construirePrompt, type Route } from "../prompts";
import { appelerMessages, URL_MESSAGES } from "./messages";
import { coutDe, identifiantModele, prixConnu } from "./prix";
import { modeleDeLaRoute, REGLES_ROUTES } from "./routes";
import { ErreurClaude, type Claude, type Niveau } from "./types";
import type { ImagesDeRoute } from "./worker-commun";

// Adresse d'Anthropic permise : la vraie ; la boucle locale (faux Anthropic des essais, service/scripts) seulement si
// l'appelant le dit (`boucle`), c'est-à-dire hors version publique (studio construit pour les essais, tests). Une autre
// adresse recevrait la clé du client : refusée.
export function URL_ANTHROPIC_PERMISE(url: string, boucle = false): boolean {
  if (url === URL_MESSAGES) return true;
  if (!boucle) return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost") && u.pathname === "/v1/messages";
  } catch { return false; }
}

export function creerClaudeCle(o: {
  cle: string | null | (() => string | null | Promise<string | null>);
  fetch?: typeof fetch; images?: ImagesDeRoute; navigateur?: boolean; url?: string; manque?: string; boucle?: boolean;
  // Modèle choisi par l'utilisateur (branche fournisseur) ; sinon celui du niveau (prix.json).
  modeleDe?: (route: Route, niveau: Niveau) => string;
}): Claude {
  const url = o.url ?? URL_MESSAGES;
  if (!URL_ANTHROPIC_PERMISE(url, o.boucle === true)) throw new Error(`adresse d'Anthropic refusée : ${url}`);
  const modelePour = (route: Route, demande?: Niveau) => {
    const niveau = modeleDeLaRoute(route, demande);
    return o.modeleDe ? o.modeleDe(route, niveau) : identifiantModele(niveau);
  };
  return {
    branche: "cle",
    async prevoir(route, demande) {
      const modele = modelePour(route, demande);
      // Le prompt est mis en cache (messages.ts) : son écriture coûte plus cher que l'entrée simple.
      return { modele, cout: (n) => (prixConnu(modele) ? coutDe(modele, { entree: 0, cacheEcriture: n, sortie: REGLES_ROUTES[route].maxJetons }) : null) };
    },
    async appeler(route, donnees, opt = {}) {
      const cle = typeof o.cle === "function" ? await o.cle() : o.cle;
      if (!cle) throw new ErreurClaude(o.manque ?? "aucune clé API Anthropic : la saisir dans les réglages", { definitive: true, code: "cle-absente" });
      const modele = modelePour(route, opt.modele);
      const r = await appelerMessages({
        cle, modele, maxJetons: REGLES_ROUTES[route].maxJetons, prompt: construirePrompt(route, donnees, "jointes"),
        images: o.images ? await o.images(route, donnees) : [], fetch: o.fetch, url,
        ...(o.navigateur ? { entetes: { "anthropic-dangerous-direct-browser-access": "true" } } : {}),
      });
      return { texte: r.texte, modele: r.modele, jetons: r.jetons, cout: r.cout, ...(r.connu ? {} : { coutConnu: false }), fournisseur: "API Anthropic (clé personnelle)" };
    },
  };
}
