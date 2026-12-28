// CLI de Motion-Studio.
//   bun scripts/ms.ts etudier <url> <dossier>
//   bun scripts/ms.ts storyboard <dossier> [--brief "texte"]
//   bun scripts/ms.ts rendre <dossier> [--musique <nom>|generee [--humeur "…"]] [--format 16:9|4:5|1:1|9:16] [--qualite 720p|1080p|4k] [--sous-titres] [--bruitages] [--moteur serveur|web [--navigateur chrome|safari] [--html-in-canvas]]
//   bun scripts/ms.ts musiques   (catalogue : musiques/musiques.json)
//   bun scripts/ms.ts visite <url> <dossier> [--secondes 12]   (film la page qui défile -> videos/visite.mp4)
//   bun scripts/ms.ts ecran <dossier> [--secondes 15]          (enregistre l'écran du Mac -> videos/ecran-….mp4)
//   bun scripts/ms.ts ui [--port 4317] [--sans-navigateur]     (studio local dans le navigateur ; port 0 : choisi par le système)
//   bun scripts/ms.ts installer chrome|whisper|claude          (app de bureau : Chrome de Remotion, modèle whisper, Claude Code)
//   bun scripts/ms.ts web [--port 4320]                        (studio web : projets dans le navigateur, rendu dans la page, sans serveur)
//   bun scripts/ms.ts film <url> <dossier> [--brief "texte"] [--modele lancement] [--voix mac:Thomas] [--maquettes 3d] [--format 9:16] [--duree 45|auto] [--histoire "…"] [--rythme "…"] [--look "…"] [--fin "…"] [--exemple <url2>] [--auto]
//   bun scripts/ms.ts film --sans-site <dossier> --brief "texte"   (images apportées dans <dossier>/images/)
//   bun scripts/ms.ts voix <dossier> [--voix mac:Thomas|elevenlabs:<id>] [--garder-voix] [--ajuster-scenes]   (synthèse des voix off ; plus de 10 % au-dessus de la durée visée : voix les plus longues raccourcies par Claude, sauf --garder-voix ; si les voix sont déjà courtes, retrait ou fusion d'une scène proposé, appliqué avec --ajuster-scenes)
//   bun scripts/ms.ts libre <dossier> <n> "intention" [--inserer] [--tous-formats]   (écrit la scène n en scène libre ; --inserer : nouvelle scène avant n ; relue dans le format du film, --tous-formats : les 4)
//   bun scripts/ms.ts demande <dossier> <n> "ce qu'il faut changer"   (modifie la scène n)
//   bun scripts/ms.ts directions <dossier>   (trois directions visuelles à comparer, sans toucher au storyboard)
//   bun scripts/ms.ts variantes <dossier> [n]   (trois réécritures de l'accroche à comparer, sans toucher au storyboard)
//   bun scripts/ms.ts annuler <dossier>   (remet le storyboard d'avant la dernière demande)
//   bun scripts/ms.ts lint <dossier> [--format 9:16]   (contrôle de mise en page, une image par scène)
//   bun scripts/ms.ts copier <film> <copie> [--format 9:16]   (copie sans rendus ni exports, coûts remis à zéro)
//   bun scripts/ms.ts marque liste | enregistrer <film> <slug> | fait <slug> "texte" [--source url] | images <slug> <film|image>… [--titre "description"]   (kits de marque)
//   bun scripts/ms.ts film --sans-site <dossier> --article <fichier.txt|.md> [--brief "angle"]   (le film part du texte d'un article)
//   bun scripts/ms.ts film --marque <slug> <dossier> --brief "…"   (un film depuis un kit, sans étude)
//   bun scripts/ms.ts exporter <dossier> --scene <n> [--webm] | --sous-titres   (exports/ : scène seule, calques transparents)
//   bun scripts/ms.ts pack <dossier>   (pack/ : extrait GIF, une image par scène, texte du post)
//   bun scripts/ms.ts rendre <dossier> --tous-formats   (les 4 formats l'un après l'autre, dans exports/)
//   bun scripts/ms.ts generer <dossier> <n> image|plan [--intention "…"]   (3 candidats, plafond 0,50 € par film)
//   bun scripts/ms.ts choisir <dossier> <n> <chemin>   (la scène n prend ce candidat)
//   bun scripts/ms.ts revenir <dossier> <n>   (remet le storyboard du rendu rendus/vN)
//   bun scripts/ms.ts reference <dossier> <fichier ou lien>   (fiche reference/reference.md ; le storyboard suit la référence)
//   bun scripts/ms.ts facecam <dossier> <prise.mp4|mov> [--insert captures/desktop.png]   (prise montée sans silences, avant la fin)
//   bun scripts/ms.ts doubler <dossier> <langue> [--voix mac:Nom]   (copie traduite <dossier>-<langue>, voix et contrôle)
//   bun scripts/ms.ts bibliotheque liste | ajouter <dossier> <n> [--nom slug] | valider <slug>   (scènes réemployables)
//   bun scripts/ms.ts verifier   (Bun, ffmpeg, Chrome, modèle branché, bruitages, musiques, disque : une ligne par point, code 1 si un point bloquant manque)
//   bun scripts/ms.ts modeles   (fournisseurs de modèles du catalogue, clés trouvées, modèles par niveau ; MS_CLAUDE=fournisseur MS_FOURNISSEUR=<id>)
//   bun scripts/ms.ts modeles tester   (un appel minuscule au fournisseur choisi : clé, modèle, coût)
//   bun scripts/ms.ts connecter chatgpt [--nouveau]   (abonnement ChatGPT : ouvre le navigateur, compte rangé dans ~/.config/motionstudio/chatgpt/ ; MS_CLAUDE=chatgpt pour s'en servir)
//   bun scripts/ms.ts deconnecter chatgpt   (révoque la session ChatGPT puis efface les jetons)
//   bun scripts/ms.ts aide   (cette liste ; aussi --help)
//   bun scripts/ms.ts lot <fichier> <dossier-racine> [--brief "commun"] [--musique nom]   (une ligne « url ; nom ; brief »)
//   bun scripts/ms.ts partager <dossier> [--titre "…"] [--dossier]   (envoi volontaire : lien de partage 90 jours ; --dossier : dossier de travail en zip, 30 jours)
// Un dossier de film contient etude.json, captures/, polices/, logo, storyboard.json, STORYBOARD.md, film.mp4.
import { resolve } from "node:path";
import { etudier } from "../src/etude/etudier";

const [commande, ...args] = process.argv.slice(2);
const option = (nom: string) => {
  const i = args.indexOf(`--${nom}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const drapeau = (nom: string) => args.includes(`--${nom}`);
const AVEC_VALEUR = ["--article", "--exemple", "--insert", "--intention", "--histoire", "--rythme", "--look", "--fin", "--scene", "--marque", "--source", "--humeur", "--duree", "--qualite", "--moteur", "--navigateur", "--nom", "--titre", "--brief", "--musique", "--format", "--secondes", "--port", "--modele", "--voix", "--maquettes"];
const positionnels = args.filter((a, i) => !a.startsWith("--") && !AVEC_VALEUR.includes(args[i - 1] ?? ""));

async function cmdEtudier(url: string, dossier: string) {
  const e = await etudier(url, resolve(dossier));
  console.log(`étude : ${e.titre}`);
  console.log(`  palette ${e.palette.fond} / ${e.palette.texte} / ${e.palette.accent}`);
  console.log(`  police ${e.police?.famille} (${e.policeSource}), logo ${e.logo ?? "aucun"}`);
  return e;
}

// Réglages du projet (projet.json) depuis les options : --modele, --voix mac:Thomas, --maquettes 3d, --format.
async function poserProjet(dossier: string, extra: Record<string, unknown> = {}) {
  const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const d = resolve(dossier);
  mkdirSync(d, { recursive: true });
  const p = join(d, "projet.json");
  let projet = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
  const voix = option("voix");
  if (option("format")) projet.format = option("format");
  if (option("maquettes")) projet.maquettes = option("maquettes");
  if (option("duree")) { const { lireDuree } = await import("../src/modeles"); projet.duree = lireDuree(option("duree")); }
  // Après le format, les maquettes et la durée : un modèle personnel (perso-…) ne remplit que ce qui n'est pas choisi.
  if (option("modele")) { const { poserModele } = await import("../src/modeles-perso"); projet = poserModele(projet, option("modele")!); }
  if (voix) { const [moteur, ...nom] = voix.split(":"); projet.voixOff = { moteur, voix: nom.join(":") || "Thomas" }; }
  if (option("brief")) projet.brief = option("brief");
  // Brief guidé (lot 5.3) : --histoire, --rythme, --look, --fin.
  if (["histoire", "rythme", "look", "fin"].some((k) => option(k))) {
    const { lireBriefGuide } = await import("../src/storyboard/brief");
    projet.briefGuide = lireBriefGuide({ ...projet.briefGuide, histoire: option("histoire"), rythme: option("rythme"), look: option("look"), fin: option("fin") });
  }
  writeFileSync(p, JSON.stringify({ ...projet, ...extra }, null, 2));
  return projet;
}

async function cmdVoix(dossier: string) {
  const { voixDuFilm } = await import("../src/voix/voix");
  const voix = option("voix");
  const reglage = voix ? { moteur: voix.split(":")[0] as "mac" | "elevenlabs", voix: voix.split(":").slice(1).join(":") || "Thomas" } : undefined;
  const { film, synthetisees } = await voixDuFilm(resolve(dossier), reglage);
  console.log(`voix : ${synthetisees} synthétisée(s), ${film.scenes.filter((s) => s.voix?.fichier).length} scène(s) parlée(s)`);
  // Durée réelle, voix posées, contre la durée visée (le storyboard n'en contrôle qu'une estimation). Plus de 10 %
  // au-dessus : voix les plus longues raccourcies par Claude (sauf --garder-voix) ; voix déjà courtes : retrait ou
  // fusion d'une scène proposé, appliqué avec --ajuster-scenes. Suite partagée avec le MCP (src/voix/apres.ts).
  const { voixEtDuree } = await import("../src/voix/apres");
  await voixEtDuree(resolve(dossier), { film, garderVoix: drapeau("garder-voix"), ajusterScenes: drapeau("ajuster-scenes"), journal: (m) => console.log(m) });
}

// Durée réelle contre la durée visée du projet (modèle ou --duree) : après la voix et après le rendu.
// Après le rendu (`dossier` : on connaît le storyboard), la ligne dit aussi pourquoi le film dépasse la durée demandée.
async function avertirDuree(dossier: string, secondes: number) {
  const { readFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { cibleDuree, ecartDuree, lireDuree } = await import("../src/modeles");
  const fp = join(resolve(dossier), "projet.json");
  const projet = existsSync(fp) ? JSON.parse(readFileSync(fp, "utf8")) : {};
  const cible = cibleDuree(projet.modele ?? "lancement", lireDuree(projet.duree));
  const ecart = ecartDuree(secondes, cible);
  let cause: string | null = null;
  const fs = join(resolve(dossier), "storyboard.json");
  if (existsSync(fs)) {
    try {
      const { film: schemaFilm } = await import("../src/film/schema");
      const { expliquerDuree, controlesDuMarkdown } = await import("../src/film/ecart-duree");
      const md = join(resolve(dossier), "STORYBOARD.md");
      const demandee = typeof lireDuree(projet.duree) === "number" ? (lireDuree(projet.duree) as number) : cible[1];
      cause = expliquerDuree(secondes, demandee, schemaFilm.parse(JSON.parse(readFileSync(fs, "utf8"))), existsSync(md) ? controlesDuMarkdown(readFileSync(md, "utf8")) : []);
    } catch { /* storyboard illisible : le rendu a déjà échoué ou réussi sans lui */ }
  }
  if (ecart && cause) console.log(`  attention : ${cause} ; raccourcir une voix ou une scène`);
  else if (ecart || cause) console.log(`  attention : ${ecart ?? cause}`);
}

async function cmdStoryboard(dossier: string) {
  const { genererStoryboard } = await import("../src/storyboard/generer");
  return genererStoryboard(resolve(dossier), option("brief") ?? "");
}

// --musique <nom> : copie la piste dans le dossier du film et l'inscrit au storyboard, avec son crédit.
async function poserMusique(dossier: string, nom = option("musique")) {
  if (!nom) return;
  // Musique originale (lot 2.6) : Lyria via treg, plafond de 0,25 $ par film ; en cas d'échec, une piste du catalogue.
  if (nom === "generee") {
    const { poserMusiqueGeneree } = await import("../src/musique/integrer");
    try {
      const m = await poserMusiqueGeneree(resolve(dossier), { humeur: option("humeur") ?? "sobre, rythmée, moderne" });
      console.log(`musique : générée (${m.chemin}), ${m.calees} coupe(s) calée(s) sur les temps forts`);
      return;
    } catch (e) {
      const { lireMusiques } = await import("../src/musiques");
      const repli = Object.keys(lireMusiques())[0];
      console.log(`  attention, musique générée impossible (${String((e as Error).message).slice(0, 200)}) : repli sur « ${repli} »`);
      nom = repli;
    }
  }
  const { lireMusiques, DOSSIER_MUSIQUES } = await import("../src/musiques");
  const musiques = lireMusiques();
  const m = musiques[nom];
  if (!m) throw new Error(`musique inconnue « ${nom} » ; au choix : ${Object.keys(musiques).join(", ")}`);
  const { copyFileSync, readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const d = resolve(dossier);
  copyFileSync(join(DOSSIER_MUSIQUES, m.fichier), join(d, "musique.mp3"));
  const sb = JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8"));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify({ ...sb, musique: { chemin: "musique.mp3", credit: m.credit } }, null, 2));
  console.log(`musique : ${m.titre} (${m.credit})`);
}

// --format 4:5 : composition verticale pour LinkedIn (16:9 par défaut).
async function poserFormat(dossier: string) {
  const f = option("format");
  if (!f) return;
  if (!["16:9", "4:5", "1:1", "9:16"].includes(f)) throw new Error(`format inconnu « ${f} » : 16:9, 4:5, 1:1 ou 9:16`);
  const { readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const p = join(resolve(dossier), "storyboard.json");
  writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), format: f }, null, 2));
}

// --sous-titres / --sans-sous-titres, --bruitages / --sans-bruitages : interrupteurs gardés dans le storyboard.
async function poserSousTitres(dossier: string) {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const p = join(resolve(dossier), "storyboard.json");
  const sb = JSON.parse(readFileSync(p, "utf8"));
  for (const [cle, nom] of [["sousTitres", "sous-titres"], ["bruitages", "bruitages"]] as const) {
    if (drapeau(nom)) sb[cle] = true;
    if (drapeau(`sans-${nom}`)) sb[cle] = false;
  }
  writeFileSync(p, JSON.stringify(sb, null, 2));
  // Les mots minutés des voix ne sont posés qu'au rendu : on regarde s'il y a une voix ou une prise à sous-titrer.
  const parle = (sb.scenes ?? []).some((s: { type?: string; voix?: { texte?: string } }) => s.voix?.texte || s.type === "facecam");
  if (drapeau("sous-titres") && !parle) console.log("  attention : pas de sous-titres, le film n'a ni voix off ni prise face caméra");
}

async function cmdRendre(dossier: string) {
  await poserMusique(dossier);
  await poserFormat(dossier);
  await poserSousTitres(dossier);
  const { lireQualite } = await import("../src/rendu/qualite");
  // Moteur serveur (@remotion/renderer) par défaut ; --moteur web : la page de rendu dans Chrome (lot W2, décision W-9).
  // App de bureau (lot 0.3) : le web dans une fenêtre de l'app par défaut, le serveur en secours.
  const { choisirMoteur, envDuRendu } = await import("../src/rendu/choix-moteur");
  await import("../src/preferences"); // moteur choisi par l'utilisateur
  const { moteur, navigateur, secours } = choisirMoteur({ moteur: option("moteur"), navigateur: option("navigateur") }, envDuRendu(process.env));
  let ok = false;
  if (moteur === "web") {
    const { rendreParLeWeb, lireNavigateur } = await import("../src/rendu/rendre-web");
    try {
      ok = await rendreParLeWeb(resolve(dossier), { qualite: lireQualite(option("qualite")), navigateur: lireNavigateur(navigateur), captureHtml: drapeau("html-in-canvas") });
    } catch (e) {
      if (!secours) throw e;
      console.log(`rendu web impossible : ${(e as Error).message}`);
    }
  }
  if (moteur === "web" && !ok && secours) console.log("secours : rendu par le moteur serveur");
  if (moteur === "serveur" || (!ok && secours)) {
    const { rendreFilm } = await import("../src/rendu/rendre");
    ok = await rendreFilm(resolve(dossier), { qualite: lireQualite(option("qualite")) });
  }
  if (ok) {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { FPS } = await import("../src/film/schema");
    await avertirDuree(dossier, JSON.parse(readFileSync(join(resolve(dossier), "rendu.json"), "utf8")).images / FPS);
  }
  return ok;
}

// Scène libre à la demande : la scène n devient (ou reste) une scène libre, réécrite selon l'intention donnée.
async function cmdLibre(dossier: string, n: number, intention: string) {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { preparerFilm, sansCodes } = await import("../src/rendu/preparer");
  const { ecrireSceneLibre, FORMATS } = await import("../src/libre/generer");
  const { storyboardMarkdown } = await import("../src/storyboard/generer");
  const d = resolve(dossier);
  const { film } = preparerFilm(JSON.parse(readFileSync(join(d, "storyboard.json"), "utf8")));
  if (!Number.isInteger(n) || n < 1 || n > film.scenes.length) throw new Error(`position ${n} hors du film (1 à ${film.scenes.length})`);
  const i = n - 1;
  const avant = film.scenes[i];
  if (!drapeau("inserer") && avant.type === "fin") throw new Error("la scène de fin reste un gabarit : choisir une autre position, ou --inserer");
  const texte = intention || (avant.type === "libre" ? avant.intention : "");
  if (texte.trim().length < 10) throw new Error("intention manquante : décrire ce que la scène montre (10 caractères au moins)");
  const nouvelle = { type: "libre" as const, intention: texte, props: {}, duree: Math.max(4, Math.min(8, avant.duree)), voix: drapeau("inserer") ? undefined : avant.voix, transition: drapeau("inserer") ? undefined : avant.transition };
  const scenes = drapeau("inserer") ? [...film.scenes.slice(0, i), nouvelle, ...film.scenes.slice(i)] : film.scenes.map((s, k) => (k === i ? nouvelle : s));
  // Relecture dans le format du film ; --tous-formats ajoute les trois autres (plus lent).
  const r = await ecrireSceneLibre(d, { ...film, scenes }, i, drapeau("tous-formats") ? { formats: FORMATS } : {});
  if (!r.reussi) throw new Error(r.erreur ?? "scène libre impossible");
  if (!drapeau("inserer") && avant.voix?.texte) console.log(`  attention : la voix de la scène est gardée (« ${avant.voix.texte} ») ; la changer dans storyboard.json si elle ne va plus avec l'image, puis ms voix`);
  const { film: ajuste, ajustements } = preparerFilm(sansCodes(r.film));
  writeFileSync(join(d, "storyboard.json"), JSON.stringify(sansCodes(ajuste), null, 2));
  writeFileSync(join(d, "STORYBOARD.md"), storyboardMarkdown(ajuste, ajustements));
  console.log(`scène ${n} : ${r.fichier} (${r.essais} essai(s))`);
}

// Après l'étude (site, marque ou sans site) : storyboard, voix off, puis rendu (--auto) ou relecture.
async function suiteFilm(dossier: string, projet: { voixOff?: unknown }) {
  await cmdStoryboard(dossier);
  if (projet.voixOff) await cmdVoix(dossier);
  if (!drapeau("auto")) {
    await poserMusique(dossier);
    console.log(`\nRelis ${dossier}/STORYBOARD.md (et corrige storyboard.json si besoin), puis : bun scripts/ms.ts rendre ${dossier}`);
    return;
  }
  process.exit((await cmdRendre(dossier)) ? 0 : 1);
}

// Usage : les lignes « bun scripts/ms.ts … » de l'en-tête de ce fichier, seule liste à tenir à jour.
async function usage() {
  const { readFileSync } = await import("node:fs");
  return readFileSync(import.meta.path, "utf8").split("\n").filter((l) => l.startsWith("//   bun scripts/ms.ts")).map((l) => l.slice(5)).join("\n");
}

async function main() {
  switch (commande) {
    case "copier": {
      // Copie d'un film pour un autre format, sans ses rendus ; coûts remis à zéro avec la provenance.
      const [source, cible] = positionnels;
      if (!source || !cible) throw new Error("usage : ms copier films/<nom> films/<nom>-9x16 [--format 9:16]");
      (await import("../src/copier")).copierFilm(resolve(source), resolve(cible), { format: option("format") });
      console.log(`copie : ${cible}${option("format") ? ` en ${option("format")}` : ""} ; puis ms lint ${cible} et ms rendre ${cible}`);
      break;
    }
    case "marque": {
      const m = await import("../src/marques/marque");
      const [sous, ...reste] = positionnels;
      if (sous === "site") {
        // Nouvelle marque depuis un site : étude dans marques/.etudes/<slug>, puis kit.
        const { join } = await import("node:path");
        const dossierEtude = join(m.RACINE_MARQUES, ".etudes", reste[1]);
        await cmdEtudier(reste[0], dossierEtude);
        console.log(`marque « ${reste[1]} » créée : ${m.marqueDepuisEtude(dossierEtude, reste[1]).nom}`);
      } else if (sous === "enregistrer") console.log(`marque « ${reste[1]} » enregistrée : ${m.marqueDepuisEtude(resolve(reste[0]), reste[1]).nom}`);
      else if (sous === "fait") {
        const k = m.lireMarque(reste[0]);
        m.ecrireMarque(reste[0], { ...k, faits: [...k.faits, { texte: reste[1], source: option("source") ?? "ajouté à la main", date: new Date().toISOString().slice(0, 10) }] });
        console.log(`fait ajouté à « ${reste[0]} » (${k.faits.length + 1} en tout)`);
      } else if (sous === "images") {
        // Captures et images d'un film étudié, ou fichiers image (--titre : leur description).
        const k = m.ajouterImagesMarque(reste[0], reste.slice(1).map((x) => resolve(x)), undefined, { alt: option("titre") });
        console.log(`marque « ${reste[0]} » : ${k.site?.captures ? "captures du site" : "pas de capture"}, ${k.images.length} image(s)`);
      } else for (const { slug, marque } of m.listerMarques()) console.log(`${slug} : ${marque.nom}, accent ${marque.charte.accent}, ${marque.faits.length} fait(s), ${marque.site?.captures ? "captures" : "sans capture"}, ${marque.images.length} image(s)`);
      break;
    }
    case "generer": {
      const { genererPourScene } = await import("../src/medias/integrer");
      const c = await genererPourScene(resolve(positionnels[0]), Number(positionnels[1]) - 1, positionnels[2] === "plan" ? "plan" : "image", { intention: option("intention") });
      console.log(`candidats (${c.cout.toFixed(2)} €) :\n${c.fichiers.map((f) => `  ${f}`).join("\n")}`);
      break;
    }
    case "choisir": {
      const { choisirCandidat } = await import("../src/medias/generer");
      choisirCandidat(resolve(positionnels[0]), Number(positionnels[1]) - 1, positionnels[2]);
      console.log(`scène ${positionnels[1]} : ${positionnels[2]}`);
      break;
    }
    case "reference": {
      const { poserReference } = await import("../src/reference/integrer");
      const f = await poserReference(positionnels[0], positionnels[1] ?? "");
      console.log(`fiche : ${f.plans.length} plans, rythme ${f.rythme}\n  ${resolve(positionnels[0])}/reference/reference.md`);
      break;
    }
    case "facecam": {
      const { poserFacecam } = await import("../src/facecam/integrer");
      await poserFacecam(positionnels[0], resolve(positionnels[1] ?? ""), { insert: option("insert") });
      break;
    }
    case "doubler": {
      const { doubler } = await import("../src/langue/doublage");
      const v = option("voix");
      await doubler(resolve(positionnels[0]), positionnels[1] ?? "", v ? { voixOff: { moteur: v.split(":")[0] as "mac" | "elevenlabs", voix: v.split(":").slice(1).join(":") } } : {});
      break;
    }
    case "demande": {
      const { modifierScene } = await import("../src/storyboard/demande");
      const r = await modifierScene(resolve(positionnels[0]), Number(positionnels[1]) - 1, positionnels[2] ?? "");
      console.log(JSON.stringify(r.scene, null, 2));
      break;
    }
    case "variantes": {
      const { proposerVariantes } = await import("../src/storyboard/variantes");
      const v = await proposerVariantes(resolve(positionnels[0]), Number(positionnels[1] ?? 1) - 1);
      console.log(JSON.stringify(v.choix, null, 2));
      break;
    }
    case "directions": {
      const { proposerDirections } = await import("../src/storyboard/directions");
      const r = await proposerDirections(resolve(positionnels[0]));
      console.log(JSON.stringify(r.choix, null, 2));
      break;
    }
    case "revenir": {
      const { revenirAVersion } = await import("../src/rendu/versions");
      revenirAVersion(resolve(positionnels[0]), Number(String(positionnels[1]).replace(/^v/, "")));
      console.log(`storyboard de la version ${positionnels[1]} remis (ms annuler pour revenir en arrière)`);
      break;
    }
    case "annuler": {
      const { annulerDerniere } = await import("../src/storyboard/demande");
      console.log(annulerDerniere(resolve(positionnels[0])));
      break;
    }
    case "bibliotheque": {
      const b = await import("../src/bibliotheque/bibliotheque");
      const [sous, ...reste] = positionnels;
      if (sous === "ajouter") {
        const slug = await b.garderScene(resolve(reste[0]), Number(reste[1]), { slug: option("nom") });
        console.log(`bibliothèque : ${slug} ajoutée, à relire puis valider (ms bibliotheque valider ${slug})`);
        console.log(JSON.stringify(b.lireEntree(slug).meta, null, 2));
      } else if (sous === "valider") {
        b.validerEntree(reste[0]);
        console.log(`bibliothèque : ${reste[0]} validée, le storyboard la voit`);
      } else {
        for (const e of b.listerBibliotheque(undefined, { toutes: true })) console.log(`${e.meta.valide ? "✓" : "·"} ${e.slug} : ${e.meta.resume}`);
      }
      break;
    }
    case "libre":
      await cmdLibre(positionnels[0], Number(positionnels[1]), positionnels[2] ?? "");
      break;
    case "etudier":
      await cmdEtudier(positionnels[0], positionnels[1]);
      break;
    case "storyboard":
      await cmdStoryboard(positionnels[0]);
      break;
    case "rendre":
      if (drapeau("tous-formats")) {
        const { exporterTousFormats } = await import("../src/rendu/exporter");
        await poserMusique(positionnels[0]);
        await poserSousTitres(positionnels[0]);
        const { rendreFilm } = await import("../src/rendu/rendre");
        const { lireQualite } = await import("../src/rendu/qualite");
        for (const f of await exporterTousFormats(resolve(positionnels[0]), (d) => rendreFilm(d, { qualite: lireQualite(option("qualite")) }))) console.log(`  ${f}`);
        break;
      }
      process.exit((await cmdRendre(positionnels[0])) ? 0 : 1);
    case "pack": {
      const { preparerPack } = await import("../src/rendu/pack");
      const p = await preparerPack(resolve(positionnels[0]));
      if (p.raisonPost) console.log(`texte du post absent : ${p.raisonPost}`);
      break;
    }
    case "exporter": {
      const e = await import("../src/rendu/exporter");
      const d = resolve(positionnels[0]);
      console.log(`export : ${drapeau("sous-titres") ? await e.exporterCalqueSousTitres(d) : await e.exporterScene(d, Number(option("scene")), { webm: drapeau("webm") })}`);
      break;
    }
    case "film": {
      // film <url> <dossier> | film --sans-site <dossier> [--brief] [--modele] [--voix mac:Thomas] [--maquettes 3d] [--format 9:16] [--auto]
      const marque = option("marque");
      if (marque) {
        const dossierM = positionnels[0];
        const m = await import("../src/marques/marque");
        const k = m.lireMarque(marque);
        const projetM = await poserProjet(dossierM, { marque, sansSite: false, ...(k.voix && !option("voix") ? { voixOff: k.voix } : {}) });
        m.etudeDepuisMarque(marque, resolve(dossierM), undefined, { titre: option("titre") ?? k.nom, brief: option("brief") ?? "" });
        console.log(`film depuis la marque « ${k.nom} »`);
        await suiteFilm(dossierM, { ...projetM, voixOff: projetM.voixOff ?? k.voix ?? undefined });
        break;
      }
      const sansSite = drapeau("sans-site");
      const [url, dossier] = sansSite ? ["", positionnels[0]] : positionnels;
      const projet = await poserProjet(dossier, { url, sansSite, ...(option("exemple") ? { exemple: option("exemple") } : {}) });
      if (sansSite) {
        const { etudeSansSite } = await import("../src/etude/etudier");
        // --article <fichier.txt|.md> : le texte d'un article comme matière du film (lot C4).
        const { readFileSync } = await import("node:fs");
        const fichierArticle = option("article");
        const article = fichierArticle ? (await import("../src/etude/article")).lireArticle({ nom: fichierArticle.split("/").pop(), texte: readFileSync(resolve(fichierArticle), "utf8") }) : null;
        etudeSansSite(resolve(dossier), option("titre") ?? (projet.titre as string) ?? dossier.split("/").pop(), option("brief") ?? "", article);
        console.log("projet sans site : étude minimale, images de images/");
      } else {
        const { etudierAPart } = await import("../src/etude/a-part");
        await etudierAPart(url, resolve(dossier));
        // --exemple <url2> : une seconde page (une réalisation à montrer), étudiée à part dans exemple/.
        const exemple = option("exemple");
        if (exemple) {
          const { etudierExemple } = await import("../src/etude/exemple");
          await etudierExemple(exemple, resolve(dossier));
        }
      }
      await suiteFilm(dossier, projet);
      break;
    }
    case "voix": {
      await cmdVoix(positionnels[0]);
      break;
    }
    case "lint": {
      // lint <dossier> [--format 9:16] : contrôle de mise en page du storyboard, une image par scène.
      const f = option("format");
      if (f && !["16:9", "4:5", "1:1", "9:16"].includes(f)) throw new Error(`format inconnu « ${f} »`);
      const { avisLint, controlerDossier, messagesLint } = await import("../src/rendu/lint");
      const debut = performance.now();
      const r = await controlerDossier(resolve(positionnels[0]), f as "16:9" | undefined);
      const messages = messagesLint(r);
      for (const s of r) if (s.erreur) console.log(`  scène ${s.scene} : ${s.erreur}`);
      console.log(messages.length ? messages.join("\n") : "mise en page : aucun défaut");
      for (const a of avisLint(r)) console.log(`avis, ${a}`);
      console.log(`  (${r.length} scènes en ${((performance.now() - debut) / 1000).toFixed(1)} s)`);
      process.exit(messages.length ? 1 : 0);
    }
    case "visite": {
      const { visiter } = await import("../src/etude/enregistrer");
      console.log(`vidéo : ${await visiter(positionnels[0], resolve(positionnels[1]), Number(option("secondes") ?? 12))}`);
      break;
    }
    case "ecran": {
      const { enregistrerEcran, enregistrerEcranParApp } = await import("../src/etude/enregistrer");
      console.log(`enregistrement de l'écran pendant ${option("secondes") ?? 15} s…`);
      // Windows (lot 0.6) : filmé par l'app de bureau ; Mac : screencapture.
      const secondes = Number(option("secondes") ?? 15);
      console.log(`vidéo : ${process.platform === "win32" ? await enregistrerEcranParApp(resolve(positionnels[0]), secondes) : enregistrerEcran(resolve(positionnels[0]), secondes)}`);
      break;
    }
    case "installer": {
      // App de bureau (lot 0.3) : ce qui se télécharge au premier lancement, progression lue par l'app.
      const quoi = positionnels[0];
      const progres = (p: number) => console.log(`PROGRES ${quoi} ${p}`);
      const inst = await import("../src/installer");
      if (quoi === "chrome") console.log(`CHROME=${await inst.installerChrome(progres)}`);
      else if (quoi === "whisper") {
        const { modeleWhisper } = await import("../src/chemins");
        await inst.telechargerVerifie({ ...inst.MODELE_WHISPER, sortie: modeleWhisper(process.env), progres });
        console.log(`WHISPER=${modeleWhisper(process.env)}`);
      } else if (quoi === "claude") {
        const { TRAVAIL } = await import("../src/chemins");
        console.log(`CLAUDE=${await inst.installerClaudeCode(progres, TRAVAIL)}`);
      } else throw new Error("installer : chrome, whisper ou claude");
      break;
    }
    case "ui": {
      const { demarrerStudio } = await import("./serveur");
      await demarrerStudio(Number(option("port") ?? 4317), !drapeau("sans-navigateur"));
      return;
    }
    case "web": {
      const { servirStudioWeb } = await import("./studio-web");
      const port = Number(option("port") ?? 4320);
      console.log(`Motion Studio (web) : http://127.0.0.1:${port}  (Ctrl+C pour arrêter)`);
      await servirStudioWeb(port).exited;
      return;
    }
    case "verifier": {
      const { verifierInstallation, formaterPoints, sondesReelles } = await import("../src/verifier");
      const { texte, code } = formaterPoints(verifierInstallation(await sondesReelles()));
      console.log(texte);
      process.exit(code);
    }
    case "connecter":
    case "deconnecter": {
      if (positionnels[0] !== "chatgpt") throw new Error(`usage : ms ${commande} chatgpt`);
      const cli = await import("../src/claude/chatgpt-cli");
      process.exit(commande === "connecter" ? await cli.cmdConnecter(process.env, { nouveau: drapeau("nouveau") }) : await cli.cmdDeconnecter(process.env));
    }
    case "modeles": {
      const { listerModeles, testerConnexion } = await import("../src/claude/modeles-cli");
      if (positionnels[0] === "tester") process.exit(await testerConnexion(process.env));
      console.log(listerModeles(process.env).join("\n"));
      const { modelesDuCompte } = await import("../src/claude/chatgpt-cli");
      console.log(`\nAbonnement ChatGPT :\n${(await modelesDuCompte(process.env)).join("\n")}`);
      break;
    }
    case "musiques": {
      const { lireMusiques } = await import("../src/musiques");
      for (const [nom, m] of Object.entries(lireMusiques())) console.log(`${nom.padEnd(14)} ${m.titre} · ${m.caractere}\n${"".padEnd(15)}${m.credit}`);
      break;
    }
    case "lot": {
      const [fichier, racine] = positionnels;
      const { readFileSync, writeFileSync } = await import("node:fs");
      const { join } = await import("node:path");
      const { lireLot, rapportCsv } = await import("../src/lot");
      const { genererStoryboard } = await import("../src/storyboard/generer");
      const { rendreFilm } = await import("../src/rendu/rendre");
      const lignes = lireLot(readFileSync(fichier, "utf8"));
      const resultats = [];
      // Un film à la fois : deux rendus simultanés peuvent bloquer l'assemblage.
      for (const [i, l] of lignes.entries()) {
        const d = resolve(racine, l.nom);
        const debut = performance.now();
        console.log(`\n[${i + 1}/${lignes.length}] ${l.url} -> ${d}`);
        try {
          const { etudierAPart } = await import("../src/etude/a-part");
          await etudierAPart(l.url, d);
          await genererStoryboard(d, [option("brief"), l.brief].filter(Boolean).join(" "));
          await poserMusique(d);
          await poserFormat(d);
          const ok = await rendreFilm(d);
          const r = JSON.parse(readFileSync(join(d, "rendu.json"), "utf8"));
          resultats.push({ nom: l.nom, url: l.url, statut: ok ? "ok" as const : "échec" as const, duree: +(r.images / 30).toFixed(1),
            secondes: Math.round((performance.now() - debut) / 1000), fichier: ok ? join(d, "film.mp4") : "", erreur: r.problemes.join(" ; ") });
        } catch (e) {
          const { existsSync, rmSync } = await import("node:fs");
          if (!existsSync(join(d, "film.mp4"))) rmSync(d, { recursive: true, force: true }); // pas de dossier orphelin
          resultats.push({ nom: l.nom, url: l.url, statut: "échec" as const, duree: null, secondes: Math.round((performance.now() - debut) / 1000),
            fichier: "", erreur: e instanceof Error ? e.message.split("\n")[0] : String(e) });
          console.log(`  échec : ${resultats.at(-1)!.erreur}`);
        }
        writeFileSync(join(resolve(racine), "rapport.csv"), rapportCsv(resultats));
      }
      const ok = resultats.filter((r) => r.statut === "ok").length;
      console.log(`\nlot : ${ok}/${resultats.length} films, rapport ${join(resolve(racine), "rapport.csv")}`);
      process.exit(ok === resultats.length ? 0 : 1);
    }
    case "partager": {
      // Envoi volontaire au service (lot 1.5) : le film rendu (lien public), ou le dossier de travail en zip.
      const url = process.env.MS_WORKER_URL, session = process.env.MS_WORKER_JETON;
      if (!url || !session) throw new Error("partager : MS_WORKER_URL et MS_WORKER_JETON (session) nécessaires");
      const { basename, dirname, join } = await import("node:path");
      const { existsSync, readFileSync } = await import("node:fs");
      const d = resolve(positionnels[0] ?? "");
      const client = (await import("../src/partage/client")).clientPartage(url, session);
      const titre = option("titre") ?? basename(d);
      let octets: Uint8Array;
      if (drapeau("dossier")) {
        const { exporterProjet } = await import("../src/stockage/projets");
        const { stockageDisque } = await import("../src/stockage/disque");
        octets = new Uint8Array(await (await exporterProjet(stockageDisque(dirname(d)), basename(d))).arrayBuffer());
      } else {
        if (!existsSync(join(d, "film.mp4"))) throw new Error(`pas de film.mp4 dans ${d} : rendre le film d'abord`);
        octets = readFileSync(join(d, "film.mp4"));
      }
      const e = await client.envoyer(octets, { type: drapeau("dossier") ? "dossier" : "rendu", titre });
      console.log(e.url ? `lien de partage : ${e.url} (jusqu'au ${e.expire})` : `dossier envoyé : ${e.id} (gardé jusqu'au ${e.expire})`);
      break;
    }
    case "aide":
    case "--help":
      console.log(await usage());
      break;
    default:
      console.error(`${commande ? `commande inconnue « ${commande} »\n\n` : ""}${await usage()}`);
      process.exit(2);
  }
}

// Erreurs lisibles : le message seul, sans trace technique.
main().catch((e) => {
  console.error(`\nerreur : ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
