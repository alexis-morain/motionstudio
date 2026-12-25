// Listes de la coque du studio (lot 5.8) : médias de tous les films, coûts par film et par mois, réglages et outils.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PLAFONDS } from "../couts";
import { PLAFOND_MODELE_DEFAUT } from "../claude/plafond";
import { preferences } from "../preferences";
import { cleElevenLabs } from "../voix/voix";
import { lexiqueFourni } from "../voix/prononciation";
import { DONNEES, FILMS, programmePresent } from "../chemins";
import { etatConnexion, trouverClaudeCode } from "../claude/claude-code";
import { FOURNISSEUR_LOCAL } from "../claude/local";
import { chatgptConnecte } from "../claude/chatgpt-fichier";
import { cleDe, fournisseurDe, modeleDuNiveau, profilDe } from "../claude/fournisseurs";
import { avertissementCode } from "../claude/capacites";

const NOM = /^[a-z0-9][a-z0-9-]{0,79}$/;
const films = (racine: string) => (existsSync(racine) ? readdirSync(racine).filter((n) => NOM.test(n) && statSync(join(racine, n)).isDirectory()) : []);
const lister = (d: string, filtre: RegExp) => (existsSync(d) ? readdirSync(d).filter((f) => filtre.test(f)) : []);

export type Media = { film: string; type: "enregistrement" | "image-generee" | "plan-genere" | "reference" | "facecam" | "image"; chemin: string; date: number };

export function mediasDesFilms(racine: string): Media[] {
  const r: Media[] = [];
  for (const film of films(racine)) {
    const d = join(racine, film);
    const pousser = (type: Media["type"], chemin: string) => r.push({ film, type, chemin, date: statSync(join(d, chemin)).mtimeMs });
    for (const f of lister(join(d, "videos"), /\.mp4$/)) pousser("enregistrement", `videos/${f}`);
    for (const f of lister(join(d, "videos", "generees"), /\.mp4$/)) pousser("plan-genere", `videos/generees/${f}`);
    for (const f of lister(join(d, "images", "generees"), /\.(png|jpe?g|webp)$/)) pousser("image-generee", `images/generees/${f}`);
    for (const f of lister(join(d, "images"), /\.(png|jpe?g|webp)$/)) pousser("image", `images/${f}`);
    if (existsSync(join(d, "reference", "reference.mp4"))) pousser("reference", "reference/reference.mp4");
    if (existsSync(join(d, "facecam", "prise-montee.mp4"))) pousser("facecam", "facecam/prise-montee.mp4");
  }
  return r.sort((a, b) => b.date - a.date);
}

type Total = Record<string, number>;
const ajouter = (t: Total, devise: string, v: number) => { t[devise] = Math.round(((t[devise] ?? 0) + v) * 10000) / 10000; };

// coutInconnu : au moins une ligne n'a pas de prix connu (cout 0 sans dire « gratuit ») ; le total est alors un minimum.
type CoutsFilm = { film: string; total: Total; claude?: Total; coutInconnu?: true };
export function coutsDesFilms(racine: string): { films: CoutsFilm[]; mois: { mois: string; total: Total; coutInconnu?: true }[] } {
  const parFilm: CoutsFilm[] = [];
  const parMois = new Map<string, Total>();
  const moisInconnus = new Set<string>();
  for (const film of films(racine)) {
    const f = join(racine, film, "couts.json");
    if (!existsSync(f)) continue;
    let postes: { date: string; cout: number; coutConnu?: boolean; devise: string; poste?: string; fournisseur?: string }[] = [];
    try { postes = JSON.parse(readFileSync(f, "utf8")).postes ?? []; } catch { continue; }
    const total: Total = {};
    const indicatif: Total = {};
    let inconnu = false;
    for (const p of postes) {
      // Claude par Claude Code (abonnement) : coût indicatif annoncé, pas une dépense ; noté à part. Par l'API (clé
      // personnelle) ou le service (crédits), c'est une vraie dépense. Les anciennes lignes sans fournisseur sont de claude -p,
      // l'ancienne voie (avant le 23/12), dont le libellé reste lu.
      // Le Claude Code de l'utilisateur (branche cli-client) et l'abonnement ChatGPT (branche chatgpt) : indicatif aussi.
      const f = p.fournisseur ?? "claude -p";
      if (p.poste === "claude" && (f.startsWith("claude -p") || f === FOURNISSEUR_LOCAL || f.includes("facturé à l'utilisateur") || f.includes("compris dans l'abonnement"))) { ajouter(indicatif, p.devise, p.cout); continue; }
      ajouter(total, p.devise, p.cout);
      const m = String(p.date).slice(0, 7);
      if (p.coutConnu === false) { inconnu = true; moisInconnus.add(m); }
      if (!parMois.has(m)) parMois.set(m, {});
      ajouter(parMois.get(m)!, p.devise, p.cout);
    }
    if (postes.length) parFilm.push({ film, total, ...(Object.keys(indicatif).length ? { claude: indicatif } : {}), ...(inconnu ? { coutInconnu: true as const } : {}) });
  }
  return { films: parFilm, mois: [...parMois].sort(([a], [b]) => b.localeCompare(a)).map(([mois, total]) => ({ mois, total, ...(moisInconnus.has(mois) ? { coutInconnu: true as const } : {}) })) };
}

// Sans `which` (absent sous Windows) : programme embarqué par l'app ou trouvé dans le PATH (lot 0.3).
const present = (cmd: string) => programmePresent(cmd);

type EnvClaude = Record<string, string | undefined>;
/**
 * Claude est-il utilisable tout de suite ? Selon la branche du moteur (MS_CLAUDE, posée par l'app) : la clé API saisie,
 * Claude Code détecté, le MCP (le Claude de l'utilisateur répond), le service (adresse et session). Sans MS_CLAUDE (moteur
 * lancé depuis les sources) : Claude Code trouvé. Sert à prévenir au premier usage, là où l'on crée un film.
 */
// avertissementLibre : une scène libre risque d'échouer avec ce modèle (local, ou capacité code inconnue) : le studio le dit.
export type EtatClaude = { pret: boolean; branche: string; fournisseur?: string; modeles?: { standard?: string; fort?: string }; avertissementLibre?: "local" | "inconnu" };
export function etatClaude(env: EnvClaude, claudeCodePresent: boolean, chatgpt: { connecte: boolean; email?: string } = { connecte: false }): EtatClaude {
  const branche = env.MS_CLAUDE || "local";
  switch (branche) {
    case "cle": return { pret: !!env.MS_CLE_ANTHROPIC, branche };
    case "mcp": return { pret: true, branche };
    // Abonnement ChatGPT : prêt si un compte est connecté (dossier du moteur, ou l'app qui le dit par MS_CHATGPT_PONT).
    case "chatgpt": return { pret: chatgpt.connecte || env.MS_CHATGPT_PONT === "1", branche, fournisseur: "chatgpt", modeles: { ...(env.MS_MODELE_STANDARD ? { standard: env.MS_MODELE_STANDARD } : {}), ...(env.MS_MODELE_FORT ? { fort: env.MS_MODELE_FORT } : {}) } };
    case "fournisseur": {
      // Fournisseur du catalogue : prêt avec une clé (ou en local), une adresse (compatible) et un modèle. Le fournisseur et
      // ses modèles sont rendus aux réglages (celui d'un niveau absent prend l'autre, comme à l'appel).
      const f = fournisseurDe(env.MS_FOURNISSEUR ?? "");
      if (!f) return { pret: false, branche };
      const r = { standard: env.MS_MODELE_STANDARD, fort: env.MS_MODELE_FORT };
      const standard = modeleDuNiveau(f, "standard", r) ?? modeleDuNiveau(f, "fort", r);
      const fort = modeleDuNiveau(f, "fort", r) ?? modeleDuNiveau(f, "standard", r);
      const pret = !!(f.urlBase || env.MS_FOURNISSEUR_URL) && (f.local || !!cleDe(f, env)) && !!standard;
      const declare = env.MS_MODELE_CODE === "0" || env.MS_MODELE_CODE === "1" ? { code: env.MS_MODELE_CODE === "1" } : {};
      // Comme à l'appel (fournisseur-commun) : rien à signaler si le modèle fort, atteint après deux refus, écrit du code.
      const sait = (m: string | undefined) => !!m && profilDe(f, m, declare).code === true;
      const avertissementLibre = standard && !(sait(fort) && !f.local) ? avertissementCode(f.id, profilDe(f, standard, declare)) : null;
      return { pret, branche, fournisseur: f.id, modeles: { ...(standard ? { standard } : {}), ...(fort ? { fort } : {}) }, ...(avertissementLibre ? { avertissementLibre } : {}) };
    }
    case "worker": return { pret: !!env.MS_WORKER_URL && !!env.MS_WORKER_JETON, branche };
    default: return { pret: claudeCodePresent, branche };
  }
}

/**
 * Claude Code trouvé, et connecté (le binaire du SDK est toujours là quand on lance le moteur depuis les sources : le trouver
 * ne suffit pas). Une réponse « connecté » est gardée une minute ; état illisible (vieux binaire) : réputé prêt.
 */
let connecteJusqua = 0;
async function claudeCodePret(trouve: ReturnType<typeof trouverClaudeCode>): Promise<boolean> {
  if (!trouve) return false;
  if (Date.now() < connecteJusqua) return true;
  const { connecte } = await etatConnexion(trouve.chemin, process.env, 5000);
  if (connecte) connecteJusqua = Date.now() + 60_000;
  return connecte !== false;
}

export const commandeMcp = (script: string, bun: string) =>
  `claude mcp add --scope user motionstudio -- "${bun}" ${script.endsWith(".js") ? "--no-install " : ""}"${script}"`;

export async function reglages(racineProjet: string) {
  const claudeCode = trouverClaudeCode(process.env, racineProjet);
  const parClaudeCode = ["local", "cli-client"].includes(process.env.MS_CLAUDE || "local");
  // Dans l'app (pas de dépôt git) : la version de l'app, passée par MS_VERSION.
  const version = process.env.MS_VERSION ?? Bun.spawnSync(["git", "-C", racineProjet, "log", "-1", "--format=%h %cs"]).stdout.toString().trim();
  return {
    version,
    outils: {
      claude: claudeCode !== null, treg: present("treg"), ffmpeg: present("ffmpeg"), whisper: present("whisper-cli"), ytdlp: present("yt-dlp"),
      clics: existsSync(join(racineProjet, "outils/clics/bin/clics")),
    },
    elevenlabs: cleElevenLabs() !== null,
    // Service facultatif (celui qu'on héberge soi-même) branché : médias générés et voix ElevenLabs par le service.
    service: !!process.env.MS_WORKER_URL && !!process.env.MS_WORKER_JETON,
    claude: etatClaude(process.env, parClaudeCode && await claudeCodePret(claudeCode), chatgptConnecte()),
    // Réglages de l'utilisateur (preferences.json) et valeurs d'usine à côté : la page montre et modifie les premiers.
    preferences: preferences(),
    plafonds: { modele: { max: PLAFOND_MODELE_DEFAUT, devise: "USD" }, ...PLAFONDS },
    prononciations: lexiqueFourni(),
    // Commande prête à coller : dans l'app, le Bun embarqué et le serveur regroupé ; depuis les sources, bun et le script.
    mcp: commandeMcp(process.env.MS_MCP ?? join(racineProjet, "scripts/mcp.ts"), process.execPath),
    dossiers: { films: FILMS, marques: join(DONNEES, "marques"), bibliotheque: join(DONNEES, "bibliotheque") },
  };
}
