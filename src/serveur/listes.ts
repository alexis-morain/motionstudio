// Listes de la coque du studio (lot 5.8) : médias de tous les films, coûts par film et par mois, réglages et outils.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PLAFONDS } from "../couts";
import { DONNEES, programmePresent } from "../chemins";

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

export function coutsDesFilms(racine: string): { films: { film: string; total: Total; claude?: Total }[]; mois: { mois: string; total: Total }[] } {
  const parFilm: { film: string; total: Total; claude?: Total }[] = [];
  const parMois = new Map<string, Total>();
  for (const film of films(racine)) {
    const f = join(racine, film, "couts.json");
    if (!existsSync(f)) continue;
    let postes: { date: string; cout: number; devise: string; poste?: string; fournisseur?: string }[] = [];
    try { postes = JSON.parse(readFileSync(f, "utf8")).postes ?? []; } catch { continue; }
    const total: Total = {};
    const indicatif: Total = {};
    for (const p of postes) {
      // Claude par claude -p (abonnement) : coût indicatif annoncé, pas une dépense ; noté à part. Par l'API (clé
      // personnelle) ou le service (crédits), c'est une vraie dépense. Les anciennes lignes sans fournisseur sont de claude -p.
      // Le Claude Code de l'utilisateur (branche cli-client) passe par son abonnement : indicatif aussi.
      const f = p.fournisseur ?? "claude -p";
      if (p.poste === "claude" && (f.startsWith("claude -p") || f.includes("facturé à l'utilisateur"))) { ajouter(indicatif, p.devise, p.cout); continue; }
      ajouter(total, p.devise, p.cout);
      const m = String(p.date).slice(0, 7);
      if (!parMois.has(m)) parMois.set(m, {});
      ajouter(parMois.get(m)!, p.devise, p.cout);
    }
    if (postes.length) parFilm.push({ film, total, ...(Object.keys(indicatif).length ? { claude: indicatif } : {}) });
  }
  return { films: parFilm, mois: [...parMois].sort(([a], [b]) => b.localeCompare(a)).map(([mois, total]) => ({ mois, total })) };
}

// Sans `which` (absent sous Windows) : programme embarqué par l'app ou trouvé dans le PATH (lot 0.3).
const present = (cmd: string) => programmePresent(cmd);

type EnvClaude = Record<string, string | undefined>;
/**
 * Claude est-il utilisable tout de suite ? Selon la branche du moteur (MS_CLAUDE, posée par l'app) : la clé API saisie,
 * Claude Code détecté, le MCP (le Claude de l'utilisateur répond), le service (adresse et session). Sans MS_CLAUDE (moteur
 * lancé depuis les sources), `claude -p` : Claude Code détecté. Sert à prévenir au premier usage, là où l'on crée un film.
 */
export function etatClaude(env: EnvClaude, claudeCodePresent: boolean): { pret: boolean; branche: string } {
  const branche = env.MS_CLAUDE || "local";
  switch (branche) {
    case "cle": return { pret: !!env.MS_CLE_ANTHROPIC, branche };
    case "mcp": return { pret: true, branche };
    case "worker": return { pret: !!env.MS_WORKER_URL && !!env.MS_WORKER_JETON, branche };
    default: return { pret: claudeCodePresent, branche };
  }
}

export function reglages(racineProjet: string) {
  // Dans l'app (pas de dépôt git) : la version de l'app, passée par MS_VERSION.
  const version = process.env.MS_VERSION ?? Bun.spawnSync(["git", "-C", racineProjet, "log", "-1", "--format=%h %cs"]).stdout.toString().trim();
  return {
    version,
    outils: {
      claude: present("claude"), treg: present("treg"), ffmpeg: present("ffmpeg"), whisper: present("whisper-cli"), ytdlp: present("yt-dlp"),
      clics: existsSync(join(racineProjet, "outils/clics/bin/clics")),
    },
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    // Service facultatif (celui qu'on héberge soi-même) branché : médias générés et voix ElevenLabs par le service.
    service: !!process.env.MS_WORKER_URL && !!process.env.MS_WORKER_JETON,
    claude: etatClaude(process.env, present("claude")),
    plafonds: PLAFONDS,
    mcp: process.env.MS_MCP ?? join(racineProjet, "scripts/mcp.ts"),
    dossiers: { films: join(DONNEES, "films"), marques: join(DONNEES, "marques"), bibliotheque: join(DONNEES, "bibliotheque") },
  };
}
