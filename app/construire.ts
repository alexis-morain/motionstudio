// Prépare l'app de bureau MotionStudio (lot 0.3) : `bun app/construire.ts [--plateforme darwin-arm64|win32-x64]`.
//   --principal   seulement le processus principal et le preload (app/dist), pour `electron app` depuis le dépôt ;
//   --epingler    calcule et écrit dans binaires.json le SHA-256 des programmes encore « null » (machine de confiance).
//                 L'app est toujours une version publique, sans clé : libre, sans filigrane ni limite.
//   --programmes ffmpeg,ffprobe   seulement ces programmes épinglés, dans construit/<plateforme>/moteur/binaires (le flux
//                 Windows les met dans le PATH des tests, qui lancent ffmpeg) ; rien d'autre n'est construit.
// Sortie : app/dist (processus principal), app/construit/<plateforme>/moteur (ressources du moteur, copiées par
// electron-builder dans Resources/moteur). Ensuite : `cd app && bunx electron-builder --config electron-builder.config.cjs`.
//
// Pourquoi pas `bun build --compile` (essayé le 8/12) : un binaire compilé ne trouve pas sur le disque les paquets
// qu'il ne peut pas embarquer (Playwright, @remotion/renderer et @remotion/bundler, qui lancent des binaires natifs et
// que webpack doit lire en fichiers) : « Cannot find package » dès l'import, et le moteur serveur assemble de toute
// façon les sources de la composition sur le disque. Le moteur est donc regroupé et minifié par `bun build` (notre
// code, prompts compris, dans scripts/ms.js), lancé par le runtime Bun embarqué, avec les dépendances de production.
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve, sep } from "node:path";
import { constantesApp, dependancesDuMoteur, fichiersDeLaComposition, liensRelatifs, RETIRES_APRES_INSTALLATION, type ConstantesApp } from "./empaquetage";
import { controlerStudioConstruit } from "../scripts/constantes-publiques";

const APP = import.meta.dir;
const DEPOT = resolve(APP, "..");
const args = process.argv.slice(2);
const option = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const PLATEFORME = option("plateforme") ?? `${process.platform}-${process.arch}`;
const PRINCIPAL_SEUL = args.includes("--principal");
const EPINGLER = args.includes("--epingler");
const SEULS = option("programmes")?.split(",").filter(Boolean) ?? null;

const lancer = (cmd: string[], cwd = DEPOT, env: Record<string, string> = {}) => {
  const r = Bun.spawnSync(cmd, { cwd, stdout: "inherit", stderr: "inherit", env: { ...process.env, ...env } });
  if (r.exitCode !== 0) throw new Error(`échec : ${cmd.join(" ")}`);
};
// Vidage d'un dossier de sortie, seulement sous app/construit ou app/dist (jamais un chemin hors de l'app).
function vider(dossier: string) {
  const d = resolve(dossier);
  if (!(d.startsWith(join(APP, "construit") + sep) || d === join(APP, "dist"))) throw new Error(`refus de vider ${d}`);
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
}

// ---------- processus principal ----------
async function principal() {
  vider(join(APP, "dist"));
  for (const [entree, nom] of [["principal/main.ts", "main.cjs"], ["principal/preload.ts", "preload.cjs"], ["principal/preload-ecran.ts", "preload-ecran.cjs"]]) {
    const r = await Bun.build({ entrypoints: [join(APP, entree)], target: "node", format: "cjs", external: ["electron", "uiohook-napi"], minify: true, outdir: join(APP, "dist"), naming: nom });
    if (!r.success) throw new Error(r.logs.join("\n"));
  }
  copyFileSync(join(DEPOT, "polices/figtree/figtree-variable.woff2"), join(APP, "pages/figtree.woff2"));
  console.log("processus principal : app/dist");
}

// ---------- programmes embarqués ----------
type Programme = { url?: string | null; source?: string; sha256: string | null; dans?: string; vers: string };
const sha256 = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

// Par curl, pas par fetch : ce processus a chargé Playwright (page de rendu), et un fetch de Bun s'y bloque ensuite
// (piège connu du moteur, vu ici le 8/12 : téléchargement figé sans un octet).
function telecharger(url: string, cible: string) {
  if (existsSync(cible)) return;
  mkdirSync(dirname(cible), { recursive: true });
  lancer(["curl", "-fsSL", "--retry", "2", "-o", `${cible}.part`, url]);
  renameSync(`${cible}.part`, cible);
}

async function programmes(moteur: string) {
  const manifeste = JSON.parse(readFileSync(join(APP, "binaires.json"), "utf8"));
  const liste = manifeste[PLATEFORME] as Record<string, Programme> | undefined;
  if (!liste) throw new Error(`plateforme ${PLATEFORME} absente de binaires.json`);
  const cache = join(APP, "cache", PLATEFORME);
  for (const [nom, p] of Object.entries(liste)) {
    if (SEULS && !SEULS.includes(nom)) continue;
    const lien = p.url ?? p.source;
    if (!lien) { console.log(`  ${nom} : aucune source publiée, voir binaires.json`); continue; }
    const fichier = join(cache, `${nom}-${lien.split("/").at(-1)}`);
    telecharger(lien, fichier);
    const h = sha256(fichier);
    if (!p.sha256) {
      if (!EPINGLER) throw new Error(`${nom} : SHA-256 non épinglé (${h}) ; relancer avec --epingler sur une machine de confiance`);
      p.sha256 = h;
      writeFileSync(join(APP, "binaires.json"), JSON.stringify(manifeste, null, 2) + "\n");
    }
    if (h !== p.sha256) throw new Error(`${nom} : SHA-256 inattendu (${h}), téléchargement refusé`);
    const cible = join(moteur, p.vers);
    mkdirSync(dirname(cible), { recursive: true });
    if (nom === "whisper-cli" && p.source) {
      // whisper.cpp ne publie ni binaire Mac ni binaire Windows x64 CPU : compilé ici depuis la source épinglée,
      // statique (Mac : Metal embarqué ; Windows : MSVC du flux windows-latest, sortie dans build/bin/Release).
      const src = join(cache, "whisper-src");
      const windows = PLATEFORME.startsWith("win32");
      const produit = windows ? join(src, "build/bin/Release/whisper-cli.exe") : join(src, "build/bin/whisper-cli");
      if (!existsSync(produit)) {
        mkdirSync(src, { recursive: true });
        lancer(["tar", "xzf", fichier, "-C", src, "--strip-components", "1"]);
        lancer(["cmake", "-B", "build", "-DCMAKE_BUILD_TYPE=Release", "-DBUILD_SHARED_LIBS=OFF", "-DWHISPER_BUILD_TESTS=OFF", "-DWHISPER_BUILD_SERVER=OFF",
          ...(windows ? [] : ["-DGGML_METAL_EMBED_LIBRARY=ON", "-DCMAKE_OSX_DEPLOYMENT_TARGET=13.0"])], src);
        lancer(["cmake", "--build", "build", "-j", "8", "--config", "Release", "--target", "whisper-cli"], src);
      }
      copyFileSync(produit, cible);
    } else if (fichier.endsWith(".zip")) {
      const extrait = join(cache, `${nom}-extrait`);
      if (!existsSync(join(extrait, p.dans!))) { mkdirSync(extrait, { recursive: true }); lancer(process.platform === "win32" ? ["tar", "-xf", fichier, "-C", extrait] : ["unzip", "-o", "-q", fichier, "-d", extrait]); }
      copyFileSync(join(extrait, p.dans!), cible);
    } else {
      copyFileSync(fichier, cible);
    }
    chmodSync(cible, 0o755);
    console.log(`  ${nom} → ${p.vers}`);
  }
}

// ---------- moteur ----------
async function moteur() {
  const sortie = join(APP, "construit", PLATEFORME, "moteur");
  vider(sortie);

  // Interface du studio, cadre des scènes libres, page de rendu : construits une fois, livrés tels quels.
  const { construireUi } = await import("../scripts/serveur");
  const { construirePageRendu } = await import("../src/rendu/rendre-web");
  // Version publique : constantes posées dans l'interface, la page de rendu (Vite, par defineDuBuild) et le moteur
  // regroupé ; reconstruites de force ; contrôlées après construction.
  const publique: ConstantesApp = constantesApp(process.env);
  Object.assign(process.env, publique.env);
  try {
    construireUi(true);
    construirePageRendu(true);
    for (const d of ["ui/dist", "ui/rendu/dist"]) {
      cpSync(join(DEPOT, d), join(sortie, d), { recursive: true });
    }
  } finally {
    // ui/dist et ui/rendu/dist sont aussi ceux du studio local d'Alexis : sans leur index, ils se reconstruisent en
    // version locale au prochain lancement (ms ui, ms rendre --moteur web).
    for (const d of ["ui/dist/index.html", "ui/rendu/dist/index.html"]) rmSync(join(DEPOT, d), { force: true });
    delete process.env.MS_VERSION_PUBLIQUE;
  }
  // Contrôle de CHAQUE page copiée dans l'app (régression du 13/12) : l'interface et la page de rendu doivent porter la
  // constante publique, sans aucune constante restée non remplacée ; sinon refus.
  for (const d of ["ui/dist", "ui/rendu/dist"]) {
    const defaut = controlerStudioConstruit(join(sortie, d));
    if (defaut) throw new Error(`${d} copié dans l'app : ${defaut}`);
  }

  // Moteur regroupé et minifié ; paquets npm laissés aux node_modules livrés à côté.
  const r = await Bun.build({ entrypoints: [join(DEPOT, "scripts/ms.ts"), join(DEPOT, "scripts/mcp.ts")], target: "bun", minify: true, packages: "external", define: publique.define,
    outdir: join(sortie, "scripts"), naming: "[name].js" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  const version = JSON.parse(readFileSync(join(APP, "package.json"), "utf8")).version;
  writeFileSync(join(sortie, "app.json"), JSON.stringify({ nom: "MotionStudio", version, plateforme: PLATEFORME }, null, 2));

  // Sources de la composition (assemblées par webpack au rendu serveur, au contrôle de mise en page et aux aperçus).
  for (const f of fichiersDeLaComposition(DEPOT)) { mkdirSync(dirname(join(sortie, f)), { recursive: true }); copyFileSync(join(DEPOT, f), join(sortie, f)); }
  copyFileSync(join(DEPOT, "src/voix/prononciation.txt"), join(sortie, "src/voix/prononciation.txt"));

  // Programmes d'abord : ils servent aussi à produire les ressources hors git qui manquent (machine neuve, flux
  // windows-latest) : bruitages synthétisés par le ffmpeg épinglé (graine fixe, mêmes fichiers), musiques CC BY
  // téléchargées depuis leurs sources (musiques/musiques.json).
  await programmes(sortie);
  if (!existsSync(join(DEPOT, "bruitages/clic.wav"))) lancer([process.execPath, join(DEPOT, "scripts/bruitages.ts")], DEPOT, { MS_BINAIRES: join(sortie, "binaires") });
  if (!existsSync(join(DEPOT, "musiques/wallpaper.mp3"))) lancer([process.execPath, join(DEPOT, "scripts/musiques.ts")]);

  // Ressources lues par le moteur.
  for (const d of ["bruitages", "musiques", "polices", "bibliotheque"]) cpSync(join(DEPOT, d), join(sortie, d), { recursive: true, filter: (f) => !f.endsWith(".DS_Store") });
  if (!existsSync(join(sortie, "bruitages/clic.wav"))) throw new Error("bruitages absents : bun scripts/bruitages.ts");
  if (!existsSync(join(sortie, "musiques/wallpaper.mp3"))) throw new Error("musiques absentes : bun scripts/musiques.ts");

  // Dépendances de production aux versions exactes installées dans le dépôt (toutes les briques Remotion à la même
  // version), patch de @remotion/renderer compris. bun install --production refuse un bun.lock élagué (« frozen ») :
  // versions épinglées dans le package.json à la place.
  const pkg = JSON.parse(readFileSync(join(DEPOT, "package.json"), "utf8"));
  const exactes = Object.fromEntries(Object.keys(dependancesDuMoteur(pkg.dependencies)).map((n) => [n, JSON.parse(readFileSync(join(DEPOT, "node_modules", n, "package.json"), "utf8")).version]));
  writeFileSync(join(sortie, "package.json"), JSON.stringify({ name: "motionstudio-moteur", private: true, type: "module", dependencies: exactes,
    patchedDependencies: pkg.patchedDependencies }, null, 2));
  cpSync(join(DEPOT, "patches"), join(sortie, "patches"), { recursive: true });
  const [os, cpu] = PLATEFORME.split("-");
  lancer([process.execPath, "install", "--production", `--os=${os}`, `--cpu=${cpu}`], sortie);
  const anthropic = join(sortie, "node_modules/@anthropic-ai");
  for (const n of readdirSync(anthropic)) if (RETIRES_APRES_INSTALLATION.test(`@anthropic-ai/${n}`)) rmSync(join(anthropic, n), { recursive: true, force: true });
  // Et la commande de @anthropic-ai/sdk, dont le lien pointerait dans le vide.
  const commandes = join(sortie, "node_modules/.bin");
  for (const n of readdirSync(commandes)) if (n.startsWith("anthropic-ai-sdk")) rmSync(join(commandes, n), { force: true });

  // Outil des clics (Mac) : compilé ici, signé avec l'app.
  if (os === "darwin" && Bun.which("swiftc")) {
    mkdirSync(join(sortie, "outils/clics/bin"), { recursive: true });
    lancer(["swiftc", "-O", join(DEPOT, "outils/clics/clics.swift"), "-o", join(sortie, "outils/clics/bin/clics")]);
  }

  // Rien d'écrit par un essai du moteur construit (cache webpack, Chrome) ne part dans l'app signée.
  for (const d of ["node_modules/.cache", ".cache", ".remotion", "node_modules/.remotion"]) rmSync(join(sortie, d), { recursive: true, force: true });

  // Mac : bibliothèques liées par nom relatif (compositeur de Remotion) reliées à @loader_path, sinon dyld les refuse
  // sous le runtime renforcé (moteur serveur arrêté par SIGABRT, vu le 13/12).
  if (os === "darwin") {
    const dossierComp = join(sortie, "node_modules/@remotion", `compositor-darwin-${cpu}`);
    if (existsSync(dossierComp)) for (const f of readdirSync(dossierComp)) {
      const chemin = join(dossierComp, f);
      if (!/Mach-O/.test(Bun.spawnSync(["file", "-b", chemin]).stdout.toString())) continue;
      const liens = liensRelatifs(Bun.spawnSync(["otool", "-L", chemin]).stdout.toString());
      const args = liens.flatMap((l) => ["-change", l, `@loader_path/${l}`]);
      if (f.endsWith(".dylib")) args.push("-id", `@loader_path/${f}`);
      if (args.length) lancer(["install_name_tool", ...args, chemin]);
    }
  }
  // Mac : liste des exécutables Mach-O du moteur, seuls fichiers à signer (electron-builder.config.cjs ignore le reste)
  // : signer et horodater les milliers de fichiers de node_modules fait tomber le service d'horodatage d'Apple (9/12).
  if (os === "darwin") {
    const candidats = (readdirSync(sortie, { recursive: true }) as string[]).filter((f) => {
      const s = statSync(join(sortie, f));
      return s.isFile() && ((s.mode & 0o111) !== 0 || /\.(node|dylib)$/.test(f));
    });
    const machO = candidats.filter((f) => /Mach-O/.test(Bun.spawnSync(["file", "-b", join(sortie, f)]).stdout.toString()));
    writeFileSync(join(APP, "construit", PLATEFORME, "macho.json"), JSON.stringify(machO.sort(), null, 2));
    console.log(`  ${machO.length} exécutables Mach-O à signer`);
  }
  console.log(`moteur : ${sortie}`);
}

if (SEULS) {
  const dossier = join(APP, "construit", PLATEFORME, "moteur");
  await programmes(dossier);
  console.log(`programmes : ${join(dossier, "binaires")}`);
} else {
  await principal();
  if (!PRINCIPAL_SEUL) await moteur();
}
