// Point d'entrée de l'interface Claude : choix de la branche, adaptation des anciens appels (une fonction prompt → texte,
// gardée pour les tests), et appel qui note modèle, jetons et coût dans couts.json.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { lireCouts, noterCouts, reglerAppel, reserverAppel, type LigneCout } from "../couts";
import { construirePrompt, type DonneesRoutes, type Route } from "../prompts";
import { LANGUES_INTERFACE } from "../i18n/langue";
import { claudeCle } from "./cle";
import { claudeFourni } from "./fournie";
import { claudeChatgptDeEnv } from "./chatgpt";
import { claudeFournisseurDeEnv } from "./fournisseur";
import { claudeCliClient, claudeLocal } from "./local";
import { avecPlafond, lirePlafondTexte } from "./plafond";
import "../preferences"; // plafond réglé par l'utilisateur
import { modeleDeLaRoute } from "./routes";
import { BRANCHES, ErreurClaude, type Branche, type Claude, type OptionsAppel, type ReponseClaude } from "./types";
import { claudeWorker } from "./worker";

export { ErreurClaude, estDefinitive, type Claude, type ReponseClaude } from "./types";

type Env = Record<string, string | undefined>;

/** Branche du projet (projet.json « claude »), sinon MS_CLAUDE, sinon « local ». */
export function brancheChoisie(dossier?: string, env: Env = process.env): Branche {
  let duProjet: unknown;
  const f = dossier ? join(dossier, "projet.json") : "";
  if (f && existsSync(f)) { try { duProjet = JSON.parse(readFileSync(f, "utf8")).claude; } catch { /* projet abîmé : réglage ignoré */ } }
  const b = String(duProjet ?? env.MS_CLAUDE ?? "local");
  if (!(BRANCHES as readonly string[]).includes(b)) throw new Error(`branche Claude « ${b} » inconnue : ${BRANCHES.join(", ")}`);
  return b as Branche;
}

export function choisirClaude(dossier?: string, env: Env = process.env): Claude {
  return avecLangueInterface(avecPlafondDuFilm(brancheDe(dossier, env), dossier, env), env);
}

function brancheDe(dossier: string | undefined, env: Env): Claude {
  switch (brancheChoisie(dossier, env)) {
    case "worker": return claudeWorker({ url: env.MS_WORKER_URL, jeton: env.MS_WORKER_JETON });
    case "cle": return claudeCle({ cle: env.MS_CLE_ANTHROPIC });
    case "mcp": return claudeFourni();
    case "chatgpt": return claudeChatgptDeEnv(env);
    case "fournisseur": return claudeFournisseurDeEnv(dossier, env);
    // Le Claude Code de l'utilisateur, dans les conditions publiées par Anthropic (src/claude/local.ts, décision du 8/12).
    case "cli-client": return claudeCliClient();
    default: return claudeLocal();
  }
}

/** Plafond de dépense du film (plafond.ts) : réglage et couts.json relus sur le disque à chaque appel. */
function avecPlafondDuFilm(claude: Claude, dossier: string | undefined, env: Env): Claude {
  const film = dossier && resolve(dossier);
  const projet = film && join(film, "projet.json");
  const plafond = () => lirePlafondTexte(projet && existsSync(projet) ? readFileSync(projet, "utf8") : null, env.MS_PLAFOND_FILM);
  return avecPlafond(claude, {
    film,
    lire: () => ({ plafond: plafond(), couts: film ? lireCouts(film) : { postes: [] } }),
    // Studio, MCP et terminal peuvent travailler sur le même film : la réservation se fait sur le disque, sous verrou.
    partage: film ? {
      reserver: (id, controle) => {
        if (!existsSync(film)) { controle({ plafond: plafond(), couts: { postes: [] } }); return; }
        reserverAppel(film, id, (couts, autres) => controle({ plafond: plafond(), couts, autres }));
      },
      regler: (id, cout) => reglerAppel(film, id, cout),
    } : undefined,
    journal: (m) => console.log(m),
    noter: (l) => { if (film && existsSync(film)) noterCouts(film, l); },
  });
}

/**
 * Langue de l'interface (lot 1.4, MS_LANGUE_INTERFACE posée par le studio) ajoutée aux données de chaque appel : les
 * prompts qui écrivent pour l'utilisateur la suivent, dans toutes les branches (le Worker la reçoit avec les données).
 * Sans elle ou inconnue, rien n'est ajouté.
 */
export function avecLangueInterface(claude: Claude, env: Env = process.env): Claude {
  const l = env.MS_LANGUE_INTERFACE;
  if (!(LANGUES_INTERFACE as readonly unknown[]).includes(l)) return claude;
  return { ...claude, appeler: (route, donnees, o) => claude.appeler(route, { ...donnees, langueInterface: l } as typeof donnees, o) };
}

export type AppelTexte = (prompt: string) => string | Promise<string>;

/** Une fonction prompt → texte (tests, anciens appelants) vue comme un Claude : elle reçoit le prompt de la route. */
export function commeClaude(x: Claude | AppelTexte): Claude {
  if (typeof x !== "function") return x;
  return {
    branche: "fonction",
    async appeler(route, donnees, o = {}) {
      modeleDeLaRoute(route, o.modele);
      const texte = await x(construirePrompt(route, donnees, "lecture"));
      return { texte, modele: "fourni", jetons: { entree: 0, sortie: 0 }, cout: 0, fournisseur: "appel fourni" };
    },
  };
}

export function ligneDeCout(route: Route, quoi: string, r: ReponseClaude): Omit<LigneCout, "date"> {
  return { quoi, poste: "claude", route, fournisseur: r.fournisseur, modele: r.modele, jetons: r.jetons, cout: r.cout, ...(r.coutConnu === false ? { coutConnu: false } : {}), ...(r.appelPaye ? { appelPaye: r.appelPaye } : {}), devise: "USD" };
}

/**
 * Appel d'une route, coût noté : dans couts.json du dossier, ou par `noter` quand le dossier n'existe pas encore
 * (doublage : la copie est écrite après la traduction).
 */
export async function appelerEtNoter<R extends Route>(claude: Claude, route: R, donnees: DonneesRoutes[R],
  o: OptionsAppel & { quoi: string; dossier?: string; noter?: (l: Omit<LigneCout, "date">) => void }): Promise<string> {
  const r = await claude.appeler(route, donnees, { modele: o.modele, idempotence: o.idempotence });
  const ligne = ligneDeCout(route, o.quoi, r);
  if (o.noter) o.noter(ligne);
  else if (o.dossier && existsSync(o.dossier)) noterCouts(o.dossier, ligne);
  return r.texte;
}
