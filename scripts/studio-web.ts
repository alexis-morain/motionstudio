// Studio web (lot W3) : construit ui/web/dist (studio, service worker, cadre des scènes libres, bruitages), puis le
// sert en fichiers statiques par `vite preview` sur http://127.0.0.1:4320. Aucun serveur applicatif : projets en
// OPFS, rendu dans la page. Usage : bun scripts/studio-web.ts [--construire-seulement]
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { construirePageRendu, PAGE_RENDU } from "../src/rendu/rendre-web";
import { join } from "node:path";
import { controlerStudioConstruit, defineDuBuild } from "./constantes-publiques";

const RACINE = join(import.meta.dir, "..");
const WEB = join(RACINE, "ui/web");
export const DIST_WEB = join(WEB, "dist");

function lancer(cmd: string[]) {
  const r = Bun.spawnSync(cmd, { cwd: RACINE, stdout: "pipe", stderr: "pipe", env: { ...process.env } }); // env explicite : MS_ESSAIS posé par un test
  // Début et fin de la sortie d'erreur : la raison (une construction publique refusée) est en tête, la pile à la fin.
  const e = r.stderr.toString();
  if (r.exitCode !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")} : ${e.length > 2000 ? `${e.slice(0, 800)}\n…\n${e.slice(-1000)}` : e}`);
}

function plusRecent(dossier: string): number {
  let t = 0;
  for (const f of readdirSync(dossier, { recursive: true }) as string[]) {
    if (f.split("/").includes("dist") || f.includes("node_modules")) continue;
    t = Math.max(t, statSync(join(dossier, f)).mtimeMs);
  }
  return t;
}

// `siBesoin` : rien à faire si ui/web/dist est plus récent que ui/ et src/.
// Studio d'essai (MS_ESSAIS=1, lot W7) : faux Anthropic permis sur la boucle locale. La version publique se construit
// sans. Le drapeau de la construction est noté dans dist/essais.txt : un changement de drapeau reconstruit.
export function construireStudioWeb(o: { siBesoin?: boolean } = {}) {
  const index = join(DIST_WEB, "index.html");
  const essais = process.env.MS_ESSAIS === "1" ? "1" : "0";
  const marque = join(DIST_WEB, "essais.txt");
  const publique = process.env.MS_VERSION_PUBLIQUE === "1";
  if (o.siBesoin && !publique && existsSync(index) && existsSync(join(DIST_WEB, "sw.js")) && existsSync(marque) && readFileSync(marque, "utf8") === essais
    && statSync(index).mtimeMs >= Math.max(plusRecent(join(RACINE, "ui")), plusRecent(join(RACINE, "src")))) return;
  lancer([join(RACINE, "node_modules/.bin/vite"), "build", "--config", join(WEB, "vite.config.ts")]);
  // Version publique (MS_VERSION_PUBLIQUE=1, retour du checker) : la construction doit porter les constantes.
  if (process.env.MS_VERSION_PUBLIQUE === "1") {
    const defaut = controlerStudioConstruit(DIST_WEB);
    if (defaut) throw new Error(defaut);
  }
  const iife = ["--target", "browser", "--format", "iife", "--minify", "--define", 'process.env.NODE_ENV="production"',
    ...Object.entries(defineDuBuild()).flatMap(([k, v]) => ["--define", `${k}=${v}`])];
  lancer(["bun", "build", join(WEB, "sw.ts"), "--outfile", join(DIST_WEB, "sw.js"), ...iife]);
  lancer(["bun", "build", join(RACINE, "ui/bac-a-sable/main.tsx"), "--outfile", join(DIST_WEB, "bac-a-sable/scene.js"), ...iife]);
  // Page de rendu du cadre isolé (retour du checker) : le studio n'exécute pas les scènes libres lui-même.
  construirePageRendu(publique);
  cpSync(join(PAGE_RENDU, "dist"), join(DIST_WEB, "rendu"), { recursive: true });
  // Bruitages (catalogue et sons, hors git) : servis avec le studio, lus par le rendu dans la page.
  const b = join(RACINE, "bruitages");
  mkdirSync(join(DIST_WEB, "bruitages"), { recursive: true });
  for (const f of readdirSync(b)) if (/\.(json|wav)$/.test(f)) copyFileSync(join(b, f), join(DIST_WEB, "bruitages", f));
  // Voix gratuites Piper (lot 0.6) : modèles servis sous /voix/ pour l'essai local et les tests. Jamais dans une version
  // publique (63 Mo chacun, au-delà des 25 Mio d'un fichier statique) : là, VITE_MS_VOIX_MODELES pointe la route du
  // service (R2), posée par service/scripts/poser-modeles-voix.ts.
  copierModelesVoix(join(DIST_WEB, "voix"), publique);
  writeFileSync(marque, essais);
}

export function copierModelesVoix(cible: string, publique: boolean) {
  const d = join(RACINE, "modeles-voix");
  if (publique || !existsSync(d)) return;
  mkdirSync(cible, { recursive: true });
  for (const f of readdirSync(d)) if (/\.onnx(\.json)?$/.test(f)) copyFileSync(join(d, f), join(cible, f));
}

export function servirStudioWeb(port = 4320) {
  construireStudioWeb({ siBesoin: true });
  return Bun.spawn([join(RACINE, "node_modules/.bin/vite"), "preview", "--config", join(WEB, "vite.config.ts"), "--port", String(port)], { cwd: RACINE, stdout: "inherit", stderr: "inherit" });
}

if (import.meta.main) {
  construireStudioWeb();
  if (process.argv.includes("--construire-seulement")) process.exit(0);
  console.log("Motion Studio (web) : http://127.0.0.1:4320  (Ctrl+C pour arrêter)");
  await servirStudioWeb().exited;
}
