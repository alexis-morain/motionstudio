// `ms verifier` : ce qu'il faut pour faire un premier film, un point par ligne. Les sondes sont passées en
// paramètre (pur et testable) ; `sondesReelles` les lit sur la machine.
import { existsSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { commandeConnexion, etatConnexion, trouverClaudeCode, type BinaireClaude, type EtatConnexion, type SourceBinaire } from "./claude/claude-code";
import { contournementChrome, type Sonde } from "./rendu/chrome-sonde";
import { etatClaude } from "./serveur/listes";

export type Sondes = {
  versionBun: string;
  programmes: Set<string>;
  chrome: string | null; // Chrome de rendu : MS_CHROME, sinon celui de Remotion s'il est téléchargé
  sondeChrome?: Sonde; // essai de 5 s de ce Chrome
  chromePlaywright?: { chemin: string; sonde: Sonde } | null; // secours, essayé seulement si le premier bloque
  claudeCode: { binaire: BinaireClaude; connexion: EtatConnexion } | null; // binaire que le moteur lancerait
  chatgptConnecte?: boolean;
  env: Record<string, string | undefined>;
  bruitagesManquants: string[];
  musiquesManquantes: string[];
  octetsLibres: number;
  plateforme: string;
};
export type Point = { nom: string; ok: boolean; bloquant: boolean; detail: string; correction?: string };

const BUN_MINI = [1, 3, 0];
const GO_MINI = 2;
const plusRecent = (v: string, mini: number[]) => {
  const n = v.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < mini.length; i++) if ((n[i] ?? 0) !== mini[i]) return (n[i] ?? 0) > mini[i];
  return true;
};

export function verifierInstallation(s: Sondes): Point[] {
  const points: Point[] = [];
  const installerFfmpeg = s.plateforme === "darwin" ? "brew install ffmpeg" : s.plateforme === "win32" ? "winget install ffmpeg" : "sudo apt install ffmpeg";

  const bunOk = plusRecent(s.versionBun, BUN_MINI);
  points.push({ nom: "Bun", ok: bunOk, bloquant: true, detail: `version ${s.versionBun}${bunOk ? "" : ` (il faut ${BUN_MINI.slice(0, 2).join(".")} ou plus)`}`, ...(bunOk ? {} : { correction: "bun upgrade" }) });

  for (const p of ["ffmpeg", "ffprobe"]) {
    const ok = s.programmes.has(p);
    points.push({ nom: p, ok, bloquant: true, detail: ok ? "trouvé" : "introuvable", ...(ok ? {} : { correction: installerFfmpeg }) });
  }

  points.push(pointChrome(s));

  const claude = etatClaude(s.env, s.claudeCode !== null && s.claudeCode.connexion.connecte !== false, { connecte: !!s.chatgptConnecte });
  const id = (s.env.MS_FOURNISSEUR ?? "").toUpperCase() || "<ID>";
  const correctionModele: Record<string, string> = {
    cle: "export MS_CLAUDE=fournisseur MS_FOURNISSEUR=anthropic MS_CLE_ANTHROPIC=sk-ant-…",
    chatgpt: "bun scripts/ms.ts connecter chatgpt (abonnement ChatGPT Plus ou Pro)",
    fournisseur: `MS_FOURNISSEUR=<id> et sa clé MS_CLE_${id} (modèle local : MS_MODELE_STANDARD) ; fournisseurs, clés et modèles : bun scripts/ms.ts modeles`,
    worker: "renseigner MS_WORKER_URL et MS_WORKER_JETON, ou choisir une autre branche (MS_CLAUDE=cli-client, chatgpt ou fournisseur)",
  };
  if (claude.branche === "local" || claude.branche === "cli-client") points.push(pointClaudeCode(s, claude.branche));
  else points.push({
    nom: "Modèle d'IA", ok: claude.pret, bloquant: true,
    detail: claude.pret ? `branche « ${claude.branche} » prête` : `branche « ${claude.branche} » non prête`,
    ...(claude.pret ? {} : { correction: correctionModele[claude.branche] ?? AUTRES_VOIES }),
  });

  const plein = (nom: string, manquants: string[], commande: string) => points.push({
    nom, ok: !manquants.length, bloquant: false,
    detail: manquants.length ? `${manquants.length} fichier(s) absent(s), nécessaires seulement avec ${nom === "Bruitages" ? "--bruitages" : "--musique"}` : "présents",
    ...(manquants.length ? { correction: commande } : {}),
  });
  plein("Bruitages", s.bruitagesManquants, "bun scripts/bruitages.ts");
  plein("Musiques", s.musiquesManquantes, "bun scripts/musiques.ts");

  const go = s.octetsLibres / 1e9;
  const diskOk = go >= GO_MINI;
  points.push({ nom: "Disque", ok: diskOk, bloquant: true, detail: `${Math.round(go * 10) / 10} Go libres${diskOk ? "" : ` (il en faut ${GO_MINI} au moins : Chrome, caches et films)`}`, ...(diskOk ? {} : { correction: "libérer de la place" }) });
  return points;
}

const AUTRES_VOIES = "abonnement ChatGPT : bun scripts/ms.ts connecter chatgpt puis MS_CLAUDE=chatgpt ; clé API ou modèle local : MS_CLAUDE=fournisseur MS_FOURNISSEUR=<id> (bun scripts/ms.ts modeles)";
const ORIGINE: Record<SourceBinaire, string> = { MS_CLAUDE_BIN: "MS_CLAUDE_BIN", sdk: "livré avec le SDK", app: "installé par l'app", path: "trouvé dans le PATH" };

// Claude Code : le binaire, puis sa connexion. Jamais l'adresse ni l'organisation du compte (claude-code.ts ne les rend pas).
function pointClaudeCode(s: Sondes, branche: string): Point {
  const base = { nom: "Modèle d'IA", bloquant: true };
  if (!s.claudeCode) {
    return s.env.MS_CLAUDE_BIN
      ? { ...base, ok: false, detail: `branche « ${branche} » : MS_CLAUDE_BIN ne mène à aucun programme (${s.env.MS_CLAUDE_BIN})`, correction: "corriger MS_CLAUDE_BIN, ou le retirer pour prendre le Claude Code livré avec le SDK" }
      : { ...base, ok: false, detail: `branche « ${branche} » : Claude Code introuvable`, correction: `bun install (Claude Code est livré avec le SDK), ou installer \`claude\` puis export MS_CLAUDE=cli-client ; ${AUTRES_VOIES}` };
  }
  const { binaire, connexion } = s.claudeCode;
  const ou = `branche « ${branche} », Claude Code ${ORIGINE[binaire.source]}`;
  if (connexion.connecte === false) return { ...base, ok: false, detail: `${ou}, pas connecté`, correction: `${commandeConnexion(binaire)} (ajouter --console pour un compte Console) ; ${AUTRES_VOIES}` };
  if (connexion.connecte === null) return { ...base, ok: true, detail: `${ou}, connexion impossible à lire : elle sera essayée au premier appel` };
  const compte = [connexion.methode, connexion.abonnement && `abonnement ${connexion.abonnement}`].filter(Boolean).join(", ");
  return { ...base, ok: true, detail: `${ou}, connecté${compte ? ` (${compte})` : ""}` };
}

function pointChrome(s: Sondes): Point {
  const nom = "Chrome de rendu";
  if (!s.chrome) return { nom, ok: true, bloquant: false, detail: "pas encore téléchargé : environ 140 Mo au premier `ms film`, ou tout de suite avec `bun scripts/ms.ts installer chrome`" };
  const impose = !!s.env.MS_CHROME && s.env.MS_CHROME_AUTO !== "1";
  const source = impose ? "MS_CHROME" : s.env.MS_CHROME ? "app" : "Remotion";
  if (!s.sondeChrome || s.sondeChrome.ok) {
    return { nom, ok: true, bloquant: false, detail: `${s.sondeChrome?.ok ? `répond (${s.sondeChrome.ms} ms)` : "présent"}, ${source} : ${s.chrome}` };
  }
  // Le moteur remplace le Chrome de Remotion ou celui de l'app ; un MS_CHROME posé par l'utilisateur et bloqué reste bloquant.
  const secours = s.chromePlaywright?.sonde.ok ? s.chromePlaywright.chemin : null;
  const bascule = !impose && !!secours;
  // Bascule possible : tout marche, la ligne reste en ✓ (audit du 25/12 : un ✗ inquiétait alors que le film sort) ; la
  // commande évite seulement de reperdre l'essai de 5 s à chaque travail.
  const detail = bascule ? `celui de Playwright, qui répond : ${secours} ; celui de ${source} ne répond pas (${s.sondeChrome.raison})`
    : `ne répond pas (${s.sondeChrome.raison}), ${source} : ${s.chrome}` + (s.chromePlaywright && !secours ? " ; celui de Playwright non plus" : "");
  return { nom, ok: bascule, bloquant: !bascule, detail, correction: secours ? `export MS_CHROME=${secours}` : contournementChrome(null) };
}

export function formaterPoints(points: Point[]): { texte: string; code: number } {
  const lignes = points.flatMap((p) => [`${p.ok ? "✓" : "✗"} ${p.nom} : ${p.detail}`, ...(p.correction ? [`    → ${p.correction}`] : [])]);
  const bloquants = points.filter((p) => !p.ok && p.bloquant);
  lignes.push("", bloquants.length ? `${bloquants.length} point(s) bloquant(s) : ${bloquants.map((p) => p.nom).join(", ")}.` : "Prêt pour un premier film.");
  return { texte: lignes.join("\n"), code: bloquants.length ? 1 : 0 };
}

export async function sondesReelles(): Promise<Sondes> {
  const { programmePresent, TRAVAIL, RACINE } = await import("./chemins");
  const { trouverChrome } = await import("./installer");
  const { chercherShellPlaywright, sonderChrome } = await import("./rendu/chrome-sonde");
  const { chatgptConnecte } = await import("./claude/chatgpt-fichier");
  const { lireBruitages, DOSSIER_BRUITAGES } = await import("./bruitages");
  const { lireMusiques, DOSSIER_MUSIQUES } = await import("./musiques");
  const manquants = (dossier: string, fichiers: string[]) => fichiers.filter((f) => !existsSync(join(dossier, f)));
  const f = statfsSync(TRAVAIL ?? RACINE);
  // Le Chrome que le rendu utiliserait : MS_CHROME, sinon celui de Remotion. Celui de Playwright n'est essayé que si
  // le premier bloque.
  const chrome = process.env.MS_CHROME || trouverChrome(TRAVAIL ?? RACINE);
  const sondeChrome = chrome ? await sonderChrome(chrome) : undefined;
  const binaire = trouverClaudeCode(process.env, RACINE);
  const pw = sondeChrome && !sondeChrome.ok ? chercherShellPlaywright() : null;
  return {
    versionBun: Bun.version,
    programmes: new Set(["ffmpeg", "ffprobe"].filter((p) => programmePresent(p))),
    chrome,
    ...(sondeChrome ? { sondeChrome } : {}),
    chromePlaywright: pw ? { chemin: pw, sonde: await sonderChrome(pw) } : null,
    claudeCode: binaire && { binaire, connexion: await etatConnexion(binaire.chemin, process.env) },
    chatgptConnecte: chatgptConnecte().connecte,
    env: process.env,
    bruitagesManquants: manquants(DOSSIER_BRUITAGES, Object.values(lireBruitages()).map((b) => b.fichier)),
    musiquesManquantes: manquants(DOSSIER_MUSIQUES, Object.values(lireMusiques()).map((m) => m.fichier)),
    octetsLibres: Number(f.bavail) * Number(f.bsize),
    plateforme: process.platform,
  };
}
