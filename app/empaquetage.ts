// Ce que l'app livre du moteur (lot 0.3), en fonctions testables ; app/construire.ts s'en sert.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { sansEssais } from "../scripts/constantes-publiques";

// Paquets qui ne servent qu'à construire l'interface et la page de rendu (déjà construites) ou au studio Remotion :
// absents de l'app. @remotion/whisper-webgpu : transcription dans la page (W6), construite avec elle ; installé dans le
// moteur, il tirerait onnxruntime-node (environ 210 Mo) que le moteur n'importe pas (vu le 9/12).
const HORS_APP = new Set(["@remotion/cli", "@remotion/player", "@remotion/web-renderer", "@remotion/google-fonts", "@remotion/whisper-webgpu"]);
export const dependancesDuMoteur = (deps: Record<string, string>) => Object.fromEntries(Object.entries(deps).filter(([n]) => !HORS_APP.has(n)));

// Tirés par le Claude Agent SDK et inutiles à l'app, retirés après l'installation des dépendances (bun n'a pas d'option pour
// en écarter un seul) : le binaire Claude Code (340 Mo, jamais redistribué : téléchargé chez Anthropic sur un clic,
// src/installer.ts) et @anthropic-ai/sdk (34 Mo, dépendance de types que sdk.mjs n'importe pas).
export const RETIRES_APRES_INSTALLATION = /^@anthropic-ai\/(claude-agent-sdk-.+|sdk)$/;

const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".json", "/index.ts", "/index.tsx"];

// Sources lues par webpack quand le moteur serveur assemble la composition (src/index.ts) : le graphe des imports
// relatifs, chemins depuis la racine du dépôt.
export function fichiersDeLaComposition(racine: string, entree = "src/index.ts"): string[] {
  const vus = new Set<string>();
  const pile = [join(racine, entree)];
  const transpileurs = { ts: new Bun.Transpiler({ loader: "ts" }), tsx: new Bun.Transpiler({ loader: "tsx" }) };
  while (pile.length) {
    const f = pile.pop()!;
    if (vus.has(f)) continue;
    vus.add(f);
    if (!/\.tsx?$/.test(f)) continue;
    const t = f.endsWith(".tsx") ? transpileurs.tsx : transpileurs.ts;
    for (const imp of t.scanImports(readFileSync(f, "utf8"))) {
      if (!imp.path.startsWith(".")) continue;
      const base = join(dirname(f), imp.path);
      const trouve = EXTENSIONS.map((e) => base + e).find((c) => existsSync(c) && !c.endsWith("/"));
      if (!trouve) throw new Error(`import introuvable dans ${relative(racine, f)} : ${imp.path}`);
      pile.push(trouve);
    }
  }
  return [...vus].map((f) => relative(racine, f).split("\\").join("/")).sort();
}

type Env = Record<string, string | undefined>;
export type ConstantesApp = { define: Record<string, string>; env: Record<string, string> };

// Constantes de construction de l'app : toujours une version publique (bac à sable des scènes libres, essais refusés).
// Aucune clé : le rendu est libre, sans filigrane ni limite.
export function constantesApp(env: Env): ConstantesApp {
  sansEssais(env);
  return {
    define: { __MS_APP_PUBLIQUE__: "true", __MS_ESSAIS__: "false" },
    env: { MS_VERSION_PUBLIQUE: "1" },
  };
}

// Bibliothèques liées par un nom relatif (sans « / » ni « @ ») dans une sortie de `otool -L` : dyld les refuse sous le
// runtime renforcé ; construire.ts les relie à @loader_path (install_name_tool) avant la signature.
export function liensRelatifs(otool: string): string[] {
  return otool.split("\n").slice(1).map((l) => l.trim().split(" (")[0]).filter((n) => n && !n.startsWith("/") && !n.startsWith("@"));
}
