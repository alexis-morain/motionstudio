// Studio local : sert l'interface (ui/dist) et l'API sur http://localhost:<port>.
// Les travaux tournent par la CLI `ms`, un journal par film dans travail.log.
import { randomBytes } from "node:crypto";
import { existsSync, openSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { creerApi } from "../src/serveur/api";
import { compterTravaux } from "../src/serveur/travaux";
import { commandeMoteur, commandeOuvrir, DONNEES, FILMS, RACINE, TRAVAIL } from "../src/chemins";

// Dans l'app de bureau (lot 0.3), RACINE = ressources de l'app (interface déjà construite), films dans userData.
const UI = join(RACINE, "ui");
const DIST = join(UI, "dist");

// Reconstruit l'interface si une source est plus récente que la version construite.
function plusRecent(dossier: string): number {
  let t = 0;
  for (const f of readdirSync(dossier, { recursive: true }) as string[]) {
    if (f.startsWith("dist") || f.includes("node_modules")) continue;
    t = Math.max(t, statSync(join(dossier, f)).mtimeMs);
  }
  return t;
}

// Cadre des scènes libres (lot 0.4) : un script classique à part (IIFE, sans module : sa page n'a pas d'origine),
// construit après Vite, qui vide ui/dist.
export const SCRIPT_CADRE = join(DIST, "bac-a-sable", "scene.js");
export function construireCadre() {
  const r = Bun.spawnSync([process.execPath, "build", join(UI, "bac-a-sable", "main.tsx"), "--outfile", SCRIPT_CADRE, "--target", "browser", "--format", "iife",
    "--minify", "--define", 'process.env.NODE_ENV="production"'], { cwd: RACINE, stdout: "inherit", stderr: "inherit" });
  if (r.exitCode !== 0) throw new Error("construction du cadre des scènes libres impossible");
}

export function construireUi(forcer = false) {
  // App de bureau : l'interface est construite à l'empaquetage, ses sources ne sont pas livrées.
  if (!existsSync(join(UI, "src"))) return;
  const index = join(DIST, "index.html");
  const source = Math.max(plusRecent(UI), plusRecent(join(RACINE, "src")));
  if (!forcer && existsSync(index) && statSync(index).mtimeMs >= source && existsSync(SCRIPT_CADRE)) return;
  console.log("construction de l'interface…");
  const r = Bun.spawnSync([join(RACINE, "node_modules/.bin", process.platform === "win32" ? "vite.exe" : "vite"), "build", "--config", join(UI, "vite.config.ts")], { cwd: RACINE, stdout: "inherit", stderr: "inherit", env: { ...process.env } });
  if (r.exitCode !== 0) throw new Error("construction de l'interface impossible");
  construireCadre();
}

export async function demarrerStudio(port: number, ouvrir: boolean) {
  construireUi();
  // Jeton de l'API tiré à chaque lancement (lot 0.4), connu de la page du studio seulement.
  const jeton = randomBytes(24).toString("base64url");
  const api = creerApi({
    racine: FILMS,
    ui: DIST,
    jeton,
    // Voix gratuite (lot 0.6) : modèles Piper cherchés dans les données de l'app puis dans le dépôt (essais), téléchargés
    // et vérifiés dans les données de l'app depuis nos fichiers (service) au premier besoin.
    modelesVoix: [join(DONNEES, "modeles", "voix"), join(RACINE, "modeles-voix")],
    telechargerVers: join(DONNEES, "modeles", "voix"),
    sourceVoix: process.env.MS_VOIX_SOURCE ?? (process.env.MS_WORKER_URL ? `${process.env.MS_WORKER_URL.replace(/\/$/, "")}/v1/voix-modeles` : null),
    lancer: compterTravaux((args, fin, env) => {
      const dossier = args.find((a) => a.startsWith(FILMS)) ?? FILMS;
      const journal = openSync(join(dossier, "travail.log"), "w");
      const p = Bun.spawn([...commandeMoteur(process.env, RACINE), ...args], { cwd: TRAVAIL, stdout: journal, stderr: journal, env: { ...process.env, ...env } });
      p.exited.then((code) => fin?.(code));
    }, (n) => { if (process.env.MS_BUREAU) console.log(`MS_TRAVAUX=${n}`); }),
  });
  // Écoute sur la boucle locale seulement (lot 0.4) : rien depuis le réseau local.
  const serveur = Bun.serve({ hostname: "127.0.0.1", port, idleTimeout: 120, maxRequestBodySize: 2 * 1024 ** 3, fetch: api });
  const adresse = `http://localhost:${serveur.port}`;
  console.log(`Motion Studio : ${adresse}  (Ctrl+C pour arrêter)`);
  // Ligne lue par l'app de bureau, qui ouvre sa fenêtre sur cette adresse (port 0 : choisi par le système).
  console.log(`MS_STUDIO=http://127.0.0.1:${serveur.port}`);
  if (ouvrir) Bun.spawn(commandeOuvrir(adresse));
  // Lancé par l'app de bureau (lot 0.3) : arrêt quand l'app ferme notre entrée standard (app quittée ou tuée).
  if (process.env.MS_BUREAU) {
    (async () => { for await (const _ of Bun.stdin.stream()) { /* rien à lire */ } process.exit(0); })().catch(() => process.exit(0));
  }
  await new Promise(() => {});
}
