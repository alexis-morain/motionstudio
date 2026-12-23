// Branche « fournisseur » sans disque ni process.env (lot F2) : partagée par le moteur (fournisseur.ts, clé et images du
// disque) et par le studio web (lot F3). Une config (fournisseur, adresse, modèles par niveau, profil déclaré) et une clé
// donnent un Claude. Anthropic passe par l'API Messages (cle-commun.ts), tous les autres par Chat Completions
// (compatible.ts). Capacités vérifiées avant l'appel, jamais de clé vers une autre adresse que celle du fournisseur.
import { construirePrompt, ROUTES_CLAUDE, type Route } from "../prompts";
import { verifierCapacites } from "./capacites";
import { appelerChat, sortieDemandee } from "./compatible";
import { creerClaudeCle } from "./cle-commun";
import { cleDe, fournisseurDe, modeleDuNiveau, profilDe, profilDepuisOpenRouter, variablesCle, type Fournisseur, type ProfilModele } from "./fournisseurs";
import { coutFournisseur } from "./prix-fournisseurs";
import { modeleDeLaRoute, REGLES_ROUTES } from "./routes";
import { appelerMessages } from "./messages";
import { ErreurClaude, type Capacite, type Claude, type Niveau } from "./types";
import type { ImagesDeRoute } from "./worker-commun";

export { cleDe, variablesCle };

export type ConfigFournisseur = {
  id: string;
  url?: string; // « compatible » : l'adresse liée à la clé ; Ollama et LM Studio : un autre hôte local
  standard?: string; fort?: string; // modèles des niveaux, sinon ceux du catalogue
  parRoute?: Partial<Record<Route, string>>; // un modèle précis pour une route (MS_MODELE_<ROUTE>, CLI)
  declare?: ProfilModele; // profil déclaré par l'utilisateur (MS_MODELE_VISION, MS_MODELE_CONTEXTE, MS_MODELE_CODE)
};

export type EntreeModelesOpenRouter = Parameters<typeof profilDepuisOpenRouter>[0];
export type OptionsFournisseur = {
  cle?: string | null | (() => string | null | undefined | Promise<string | null | undefined>);
  fetch?: typeof fetch; images?: ImagesDeRoute; attente?: number; navigateur?: boolean;
  // Lecture de https://openrouter.ai/api/v1/models, une fois par processus ; injectable pour les tests.
  modelesOpenRouter?: () => Promise<EntreeModelesOpenRouter[]>;
};

// Profils d'OpenRouter, lus une fois par processus (ou par page).
let profilsOpenRouter: Promise<Map<string, ProfilModele>> | null = null;
export const reinitialiserProfilsOpenRouter = () => { profilsOpenRouter = null; };

async function lireProfilsOpenRouter(o: OptionsFournisseur): Promise<Map<string, ProfilModele>> {
  profilsOpenRouter ??= (async () => {
    const m = new Map<string, ProfilModele>();
    try {
      const liste = o.modelesOpenRouter ? await o.modelesOpenRouter()
        : ((await (await (o.fetch ?? fetch)("https://openrouter.ai/api/v1/models")).json()) as { data?: EntreeModelesOpenRouter[] }).data ?? [];
      for (const e of liste) if (e.id) m.set(e.id, profilDepuisOpenRouter(e));
    } catch { /* liste illisible : profils inconnus, on tente */ }
    return m;
  })();
  return profilsOpenRouter;
}

const AUTRE: Record<Niveau, Niveau> = { standard: "fort", fort: "standard" };
const nomVariable = (n: Niveau) => `MS_MODELE_${n.toUpperCase()}`;

export function claudeFournisseur(config: ConfigFournisseur, o: OptionsFournisseur = {}): Claude {
  const f = fournisseurDe(config.id);
  if (!f) throw new Error(`fournisseur « ${config.id} » inconnu`);
  const reglages = { standard: config.standard, fort: config.fort };
  // Modèle d'une route à un niveau : celui de la route, sinon le niveau (réglage puis catalogue), sinon l'autre niveau.
  const modeleDe = (route: Route, niveau: Niveau): string => {
    const m = config.parRoute?.[route] || modeleDuNiveau(f, niveau, reglages) || modeleDuNiveau(f, AUTRE[niveau], reglages);
    if (!m) throw new ErreurClaude(`aucun modèle choisi pour ${f.nom} : le donner (${nomVariable(niveau)}=<modèle>, ou dans les réglages)`, { definitive: true, code: "modele-absent" });
    return m;
  };
  const cleActuelle = async () => (typeof o.cle === "function" ? await o.cle() : o.cle) || null;
  const manque = `aucune clé ${f.nom} : la mettre dans ${variablesCle(f).join(" ou ")} (ou dans les réglages de l'app)`;

  if (f.protocole === "anthropic") {
    const c = creerClaudeCle({ cle: cleActuelle, fetch: o.fetch, images: o.images, navigateur: o.navigateur, manque, modeleDe });
    return { ...c, branche: "fournisseur", designation: async () => null }; // Anthropic par clé : c'est Claude
  }

  const profil = async (modele: string): Promise<ProfilModele> => {
    const declare = config.declare ?? {};
    return profilDe(f, modele, f.id === "openrouter" ? { ...(await lireProfilsOpenRouter(o)).get(modele), ...declare } : declare);
  };
  const etiquette = f.local ? `${f.nom} (local)` : `${f.nom} (clé personnelle)`;

  return {
    branche: "fournisseur",
    // Anthropic par clé : c'est Claude. Les autres : le modèle réel et son fournisseur.
    async designation(route, niveau = "standard") { return f.id === "anthropic" ? null : `${modeleDe(route, niveau)} (${f.nom})`; },
    async capacites(route, niveau = "standard") {
      try {
        const modele = modeleDe(route, niveau);
        const cap = verifierCapacites(route, await profil(modele), modele, f.id);
        // La scène libre passe au niveau fort après deux refus : si ce modèle-là écrit du code, rien à signaler.
        if (cap.statut === "ok" && cap.avertissement && niveau !== "fort" && (REGLES_ROUTES[route].modeles as readonly string[]).includes("fort")) {
          const fort = modeleDe(route, "fort");
          if ((await profil(fort)).code === true && !f.local) return { statut: "ok", maxJetons: cap.maxJetons };
        }
        return cap;
      } catch (e) {
        if (e instanceof ErreurClaude) return { statut: "refus", erreur: e } as Capacite;
        throw e;
      }
    },
    // Ollama et LM Studio ne coûtent rien : pas de plafond.
    ...(f.local ? {} : { async prevoir(route: Route, demande?: Niveau) {
      const modele = modeleDe(route, modeleDeLaRoute(route, demande));
      const p = await profil(modele);
      const cap = verifierCapacites(route, p, modele, f.id);
      const sortie = sortieDemandee(f, cap.statut === "ok" ? cap.maxJetons : REGLES_ROUTES[route].maxJetons, p);
      return { modele, cout: (n: number) => { const c = coutFournisseur(f.id, modele, { entree: n, sortie }, undefined, p.prix); return c.connu ? c.cout : null; } };
    } }),
    async appeler(route, donnees, opt = {}) {
      if (!ROUTES_CLAUDE.includes(route)) throw new ErreurClaude(`route inconnue : ${route}`, { definitive: true, code: "route" });
      const modele = modeleDe(route, modeleDeLaRoute(route, opt.modele));
      const cle = f.local ? null : await cleActuelle();
      if (!f.local && !cle) throw new ErreurClaude(manque, { definitive: true, code: "cle-absente" });
      const p = await profil(modele);
      const cap = verifierCapacites(route, p, modele, f.id);
      if (cap.statut === "refus") throw cap.erreur;
      if (cap.statut === "sauter") throw new ErreurClaude(`${cap.raison} : la route « ${route} » ne s'y exécute pas`, { definitive: true, code: "capacite" });
      const r = await appelerChat({
        fournisseur: f, cle, modele, maxJetons: cap.maxJetons, prompt: construirePrompt(route, donnees, "jointes"),
        images: o.images ? await o.images(route, donnees) : [], json: REGLES_ROUTES[route].json, profil: p,
        url: config.url, urlLiee: f.urlBase ? undefined : config.url, fetch: o.fetch, attente: o.attente,
      });
      return { texte: r.texte, modele: r.modele, jetons: r.jetons, cout: r.cout, coutConnu: r.connu, fournisseur: etiquette };
    },
  };
}

export type ResultatTest = { texte: string; modele: string; fournisseur: string; jetons: { entree: number; sortie: number }; cout: number; connu: boolean };

// Sortie permise au test : un modèle qui réfléchit doit pouvoir réfléchir puis répondre « ok » (20 jetons ne suffisaient pas).
export const JETONS_TEST = 1000;

/**
 * « Tester la connexion » : un appel minuscule (le niveau standard, une phrase), sans passer par les capacités d'une route
 * (un contexte de 4 096 jetons suffit à répondre « ok »). Rend la réponse et le coût, ou l'erreur lisible de l'API.
 */
export async function testerFournisseur(config: ConfigFournisseur, o: OptionsFournisseur = {}): Promise<ResultatTest> {
  const f = fournisseurDe(config.id);
  if (!f) throw new Error(`fournisseur « ${config.id} » inconnu`);
  const modele = config.standard || modeleDuNiveau(f, "standard") || config.fort || modeleDuNiveau(f, "fort");
  if (!modele) throw new ErreurClaude(`aucun modèle choisi pour ${f.nom} : le donner (MS_MODELE_STANDARD=<modèle>, ou dans les réglages)`, { definitive: true, code: "modele-absent" });
  const cle = (typeof o.cle === "function" ? await o.cle() : o.cle) || null;
  if (!f.local && !cle) throw new ErreurClaude(`aucune clé ${f.nom} : la mettre dans ${variablesCle(f).join(" ou ")} (ou dans les réglages de l'app)`, { definitive: true, code: "cle-absente" });
  const prompt = "Réponds par le seul mot : ok";
  if (f.protocole === "anthropic") {
    const r = await appelerMessages({ cle: cle!, modele, maxJetons: JETONS_TEST, prompt, fetch: o.fetch, attente: o.attente, essais: 1,
      ...(o.navigateur ? { entetes: { "anthropic-dangerous-direct-browser-access": "true" } } : {}) });
    return { texte: r.texte, modele: r.modele, fournisseur: f.nom, jetons: r.jetons, cout: r.cout, connu: r.connu };
  }
  const r = await appelerChat({ fournisseur: f, cle, modele, maxJetons: JETONS_TEST, effort: true, prompt, url: config.url, urlLiee: f.urlBase ? undefined : config.url, fetch: o.fetch, attente: o.attente, essais: 1 });
  return { texte: r.texte, modele: r.modele, fournisseur: f.nom, jetons: r.jetons, cout: r.cout, connu: r.connu };
}

export type { Fournisseur };
