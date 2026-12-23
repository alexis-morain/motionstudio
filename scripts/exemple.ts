// Fabrication mesurée des films d'exemple (23/12). Chaque commande `ms` passe par ici pour être minutée et notée dans
// exemples/<slug>/journal.json ; la preuve se construit ensuite à partir du journal, de couts.json et de rendu.json.
//   bun scripts/exemple.ts lancer <slug> "<étape>" -- <arguments de ms.ts>   (le film vit dans films/ex-<slug>)
//   bun scripts/exemple.ts preuve <slug>     (exemples/<slug>/preuve.json, d'après exemples/<slug>/exemple.json)
//   bun scripts/exemple.ts apercu <slug> [--poster <secondes>]   (ui/public/exemples/<slug>/apercu.mp4 en 720p et poster.jpg)
//   bun scripts/exemple.ts catalogue         (src/exemples/catalogue.json : ce que lisent la galerie et le site)
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { construirePreuve, type EtapeJournal, type Gabarit, type Preuve, type SourceExemple, type FormatFilm } from "../src/exemples/preuve";
import { lireCoutsTexte } from "../src/couts-commun";

const RACINE = resolve(import.meta.dir, "..");
const [commande, slug, ...reste] = process.argv.slice(2);
const dossierExemple = (s: string) => join(RACINE, "exemples", s);
const dossierFilm = (s: string) => join(RACINE, "films", `ex-${s}`);
const lireJson = <T>(p: string, defaut: T): T => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : defaut);

// Fiche écrite à la main pour chaque exemple : ce que la preuve ne peut pas deviner.
type FicheExemple = {
  titre: string; modele: string; format: FormatFilm; source: SourceExemple;
  montre: { fr: string; en: string }; fonctions: string[]; retouches: { fr: string; en: string }[]; gabarit: Gabarit;
  fictive?: boolean;
};

async function lancer() {
  const i = reste.indexOf("--");
  const etape = reste[0];
  const args = reste.slice(i + 1);
  if (!slug || !etape || i < 0 || !args.length) throw new Error('usage : exemple.ts lancer <slug> "<étape>" -- <arguments de ms.ts>');
  mkdirSync(dossierExemple(slug), { recursive: true });
  const ligne = ["bun", "scripts/ms.ts", ...args].map((a) => (/[\s"«»']/.test(a) ? JSON.stringify(a) : a)).join(" ");
  const debut = new Date();
  const t0 = performance.now();
  console.log(`[exemple ${slug}] ${etape} : ${ligne}`);
  const p = Bun.spawn(["bun", "scripts/ms.ts", ...args], { cwd: RACINE, stdout: "inherit", stderr: "inherit", env: process.env });
  const code = await p.exited;
  const secondes = Math.round((performance.now() - t0) / 100) / 10;
  const journal = lireJson<EtapeJournal[]>(join(dossierExemple(slug), "journal.json"), []);
  journal.push({ etape, commande: ligne, debut: debut.toISOString(), secondes, code });
  writeFileSync(join(dossierExemple(slug), "journal.json"), JSON.stringify(journal, null, 2) + "\n");
  console.log(`[exemple ${slug}] ${etape} : ${secondes} s, code ${code}`);
  process.exit(code);
}

function preuve(s: string): Preuve {
  const fiche = lireJson<FicheExemple | null>(join(dossierExemple(s), "exemple.json"), null);
  if (!fiche) throw new Error(`exemples/${s}/exemple.json manquant`);
  const film = dossierFilm(s);
  const rendu = lireJson<{ images: number; secondesDeCalcul?: number; secondes?: string; miseEnPage?: string[] }>(join(film, "rendu.json"), { images: 0 });
  const p = construirePreuve({
    slug: s, titre: fiche.titre, modele: fiche.modele, format: fiche.format, source: fiche.source,
    journal: lireJson<EtapeJournal[]>(join(dossierExemple(s), "journal.json"), []),
    couts: lireCoutsTexte(existsSync(join(film, "couts.json")) ? readFileSync(join(film, "couts.json"), "utf8") : null),
    rendu, retouches: fiche.retouches.map((r) => r.fr), fonctions: fiche.fonctions, lint: rendu.miseEnPage ?? [],
  });
  writeFileSync(join(dossierExemple(s), "preuve.json"), JSON.stringify(p, null, 2) + "\n");
  return p;
}

function apercu(s: string) {
  const film = join(dossierFilm(s), "film.mp4");
  if (!existsSync(film)) throw new Error(`${film} manquant : rendre le film d'abord`);
  const sortie = join(RACINE, "ui/public/exemples", s);
  mkdirSync(sortie, { recursive: true });
  // 720 sur le petit côté (1280×720, 720×1280, 720×900, 720×720), H.264 CRF 28, son AAC 96 kb/s, faststart pour lire
  // pendant le téléchargement.
  const filtre = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)':flags=lanczos";
  const r = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-i", film, "-vf", filtre, "-c:v", "libx264", "-preset", "slow", "-crf", "28",
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", join(sortie, "apercu.mp4")]);
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  const i = process.argv.indexOf("--poster");
  const t = i >= 0 ? process.argv[i + 1] : "1.5";
  const q = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-ss", t, "-i", join(sortie, "apercu.mp4"), "-frames:v", "1", "-q:v", "4", join(sortie, "poster.jpg")]);
  if (q.exitCode !== 0) throw new Error(q.stderr.toString());
  const mo = (f: string) => (statSync(join(sortie, f)).size / 1e6).toFixed(2);
  console.log(`aperçu : ${mo("apercu.mp4")} Mo, poster : ${mo("poster.jpg")} Mo`);
}

function catalogue() {
  const racine = join(RACINE, "exemples");
  const ordre = lireJson<string[]>(join(racine, "ordre.json"), []);
  const slugs = ordre.filter((s) => existsSync(join(racine, s, "preuve.json")));
  const liste = slugs.map((s) => {
    const fiche = lireJson<FicheExemple>(join(racine, s, "exemple.json"), null as never);
    const p = lireJson<Preuve>(join(racine, s, "preuve.json"), null as never);
    return { slug: s, titre: fiche.titre, fictive: !!fiche.fictive, montre: fiche.montre, gabarit: fiche.gabarit, retouches: fiche.retouches,
      preuve: { modele: p.modele, format: p.format, source: p.source, totalSecondes: p.totalSecondes, essais: p.essais, coutReel: p.coutReel,
        coutEquivalentApi: p.coutEquivalentApi, dureeFilm: p.dureeFilm, secondesDeCalcul: p.secondesDeCalcul, retouches: p.retouches, statut: p.statut,
        date: p.date, etapes: p.etapes.map((e) => ({ etape: e.etape, secondes: e.secondes, code: e.code })) } };
    // Pas les commandes : leur brief peut nommer une personne (tests/premier-usage.test.ts) ; elles restent dans docs/exemples.md.
  });
  writeFileSync(join(RACINE, "src/exemples/catalogue.json"), JSON.stringify(liste, null, 2) + "\n");
  let poids = 0;
  for (const s of slugs) for (const f of readdirSync(join(RACINE, "ui/public/exemples", s))) poids += statSync(join(RACINE, "ui/public/exemples", s, f)).size;
  console.log(`catalogue : ${liste.length} exemple(s), médias ${(poids / 1e6).toFixed(1)} Mo`);
}

// docs/exemples.md : le tableau des six preuves et le détail de chaque film, refait d'après les fichiers.
function doc() {
  const racine = join(RACINE, "exemples");
  const slugs = lireJson<string[]>(join(racine, "ordre.json"), []).filter((s) => existsSync(join(racine, s, "preuve.json")));
  const n = (x: number, d = 1) => x.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const { dureeLisible } = require("../src/exemples/preuve") as typeof import("../src/exemples/preuve");
  const lignes: string[] = [];
  const details: string[] = [];
  let poids = 0;
  for (const s of slugs) {
    const f = lireJson<FicheExemple>(join(racine, s, "exemple.json"), null as never);
    const p = lireJson<Preuve>(join(racine, s, "preuve.json"), null as never);
    const mo = ["apercu.mp4", "poster.jpg"].reduce((t, x) => t + (existsSync(join(RACINE, "ui/public/exemples", s, x)) ? statSync(join(RACINE, "ui/public/exemples", s, x)).size : 0), 0) / 1e6;
    poids += mo;
    const source = p.source.type === "site" ? p.source.url.replace(/^https?:\/\//, "") : `brief${f.fictive ? " (marque fictive)" : ""}`;
    lignes.push(`| [${f.titre}](#${s}) | ${p.modele} | ${p.format} | ${source} | ${n(p.dureeFilm)} s | ${dureeLisible(p.totalSecondes, "fr")} | ${Math.max(1, p.essais.storyboard)} | ${p.essais.appels} | ${n(p.coutEquivalentApi, 2)} $ | ${p.statut === "brut" ? "brut" : `retouché (${p.retouches.length})`} | ${n(mo, 2)} Mo |`);
    details.push([
      `### ${f.titre}`, "", `<a id="${s}"></a>`, "",
      `${f.montre.fr}`, "",
      `- Fonctions montrées : ${p.fonctions.join(", ")}.`,
      `- Étapes : ${p.etapes.map((e) => `${e.etape} ${n(e.secondes)} s${e.code ? " (échec)" : ""}`).join(" ; ")}. Total ${dureeLisible(p.totalSecondes, "fr")}.`,
      `- Modèle : ${p.essais.appels} appel(s), storyboard en ${Math.max(1, p.essais.storyboard)} essai(s)${p.essais.libre ? `, scène libre en ${p.essais.libre} essai(s)` : ""}${p.essais.retouches ? `, ${p.essais.retouches} retouche(s) demandée(s)` : ""}. Fournisseur : ${p.fournisseurs.join(", ") || "aucun"}.`,
      `- Coût réel : ${n(p.coutReel, 2)} $. Équivalent API : ${n(p.coutEquivalentApi, 2)} $.`,
      `- Rendu : ${p.secondesDeCalcul !== null ? `${n(p.secondesDeCalcul)} s de calcul` : "non mesuré"}, film de ${n(p.dureeFilm)} s.${p.lint.length ? ` Contrôle de mise en page : ${p.lint.join(" ; ")}.` : " Contrôle de mise en page : aucun défaut."}`,
      `- Retouches : ${f.retouches.length ? f.retouches.map((r) => r.fr).join(" ") : "aucune, film tel que sorti du moteur."}`,
      "", "```bash", ...p.commandes, "```", "",
    ].join("\n"));
  }
  const texte = [
    "# Films d'exemple", "",
    "Six films faits par MotionStudio le 23/12/2026 pour la galerie du studio (`#/exemples`) et la section « Exemples » du site.",
    "Chaque commande est passée par `bun scripts/exemple.ts lancer`, qui la minute et la note dans `exemples/<slug>/journal.json` ;",
    "`bun scripts/exemple.ts preuve <slug>` en tire `preuve.json` avec `couts.json` et `rendu.json` du film. Ce fichier est refait par",
    "`bun scripts/exemple.ts doc`.", "",
    "Conditions : MacBook d'Alexis (Apple Silicon), modèle par Claude Code (`MS_CLAUDE=cli-client`, abonnement Max, donc 0 € réel),",
    "caches chauds (Chrome de rendu et navigateur d'étude déjà téléchargés, environ 230 Mo au tout premier film). Le temps compte",
    "le calcul de la machine et les retouches demandées au modèle, pas le temps de relecture humaine. L'équivalent API est le coût",
    "que Claude Code annonce pour chaque appel, au prix public de l'API.", "",
    "| Film | Modèle | Format | Source | Durée | Fait en | Essais | Appels | Équivalent API | État | Aperçu |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...lignes, "",
    `Poids des aperçus livrés (720p, H.264 CRF 28, et poster) : ${n(poids)} Mo pour ${slugs.length} films.`, "",
    "## Détail", "", ...details,
    "## Conditions de mesure, à savoir", "",
    "Le 23/12, sur ce Mac, le Chrome Headless Shell 158 que Remotion télécharge ne déclenchait plus `requestAnimationFrame` :",
    "rendu, contrôle de mise en page et 5 tests de `tests/lint.test.ts` échouaient sur « Waiting for root component to load »,",
    "dans ce dépôt comme dans le dépôt principal. Les six films ont été faits avec `MS_CHROME` pointé sur le headless shell 149",
    "de Playwright (`~/Library/Caches/ms-playwright/chromium_headless_shell-1228/…`). Un premier passage du film de lancement,",
    "qui a téléchargé Chrome et vu son contrôle de mise en page échouer, a été écarté et refait : il n'est pas compté.", "",
    "## Pour que les exemples tournent sur le site public (proposition, rien n'est fait)", "",
    "- Tel quel, ça tient : `bun run build` du site copie les aperçus dans `public/medias/exemples/` (10 Mo en tout, le plus gros",
    "  fichier fait 3 Mo, sous la limite de 25 Mio par fichier des assets Workers) et `worker.js` sert déjà `/medias/*` par plages",
    "  pour Safari. Le studio web les embarque aussi (dossier public commun `ui/public/`). Il suffit de construire et déployer.",
    "- Si la galerie grossit (plus d'une dizaine de films, ou des versions 1080p) : un bucket R2 `motionstudio-medias` sur le",
    "  compte « MORAIN Account », servi sur `medias.motionstudio.morain.fr` (domaine personnalisé R2, cache long, en-tête",
    "  `accept-ranges`), envoi par `wrangler r2 object put` depuis une commande `exemple.ts publier`. Le dépôt ne garderait que",
    "  les posters et le catalogue, avec l'adresse R2 de chaque vidéo. Coût : stockage R2 sous le palier gratuit (10 Go), sortie gratuite.",
    "- Le dépôt public reçoit `exemples/` et `docs/exemples.md` (ajoutés à `PUBLIES`) : sans eux, les liens du README seraient morts.",
  ].join("\n");
  writeFileSync(join(RACINE, "docs/exemples.md"), texte.trimEnd() + "\n");
  console.log(`docs/exemples.md : ${slugs.length} film(s)`);
}

if (commande === "lancer") await lancer();
else if (commande === "doc") doc();
else if (commande === "preuve") { const p = preuve(slug); console.log(JSON.stringify({ total: p.totalSecondes, essais: p.essais, api: p.coutEquivalentApi, statut: p.statut }, null, 0)); }
else if (commande === "apercu") apercu(slug);
else if (commande === "catalogue") catalogue();
else { console.log(readFileSync(import.meta.path, "utf8").split("\n").filter((l) => l.startsWith("//   bun")).map((l) => l.slice(5)).join("\n")); }
