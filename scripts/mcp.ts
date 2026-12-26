// Serveur MCP (stdio) de Motion-Studio : piloter le moteur depuis Claude.
// Déclaration : claude mcp add --scope user motion-studio -- bun <chemin>/scripts/mcp.ts
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { etudierAPart } from "../src/etude/a-part";
import { film, FPS, dureeFilmImages } from "../src/film/schema";
import { preparerFilm } from "../src/rendu/preparer";
import { genererStoryboard, storyboardMarkdown } from "../src/storyboard/generer";
import { lireMusiques } from "../src/musiques";
import { lireFicheRendu } from "../src/rendu/fiche";
import { dossierDuFilm } from "../src/dossier-film";
import { commandeMoteur, DONNEES, FILMS, RACINE, TRAVAIL } from "../src/chemins";

// stdout porte le protocole : tout journal part sur stderr.
console.log = (...a: unknown[]) => console.error(...a);

// Dans l'app de bureau (lot 0.3) : films dans userData (MS_DONNEES), moteur regroupé lancé par le Bun embarqué.
const MOTEUR = commandeMoteur(process.env, RACINE);
// Lot 0.4 : un outil MCP ne lit ni n'écrit hors du dossier d'un film, sous films/ (refus clair sinon).
const dossierDe = (d: string) => dossierDuFilm(d, FILMS);
const texte = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const erreur = (t: string) => ({ content: [{ type: "text" as const, text: t }], isError: true });
const lire = (f: string) => readFileSync(f, "utf8");

const serveur = new McpServer({ name: "motion-studio", version: "0.1.0" });
const dossier = z.string().describe("Dossier du film : nom simple rangé dans Motion-Studio/films/, ou chemin absolu sous ce dossier");

serveur.registerTool("etudier_site", {
  description: "Étape 1. Étudie un site (captures desktop et mobile, palette, police, logo, textes) et écrit etude.json dans le dossier du film.",
  inputSchema: { url: z.string().url(), dossier },
}, async ({ url, dossier: d }) => {
  const e = await etudierAPart(url, dossierDe(d));
  return texte(JSON.stringify({
    dossier: dossierDe(d), titre: e.titre, langue: e.langue, palette: e.palette, police: e.police?.famille,
    policeSource: e.policeSource, logo: e.logo, h1: e.h1, h2: e.h2, captures: e.captures,
  }, null, 2));
});

serveur.registerTool("proposer_storyboard", {
  description: "Étape 2. Fait écrire le storyboard par ton modèle (celui que le moteur utilise : MS_CLAUDE, fournisseur) à partir de etude.json, le valide (schéma, chiffres sourcés, mots bannis, durées de lecture) et rend STORYBOARD.md. Le montrer à Alexis avant de rendre.",
  inputSchema: {
    dossier,
    brief: z.string().optional().describe("Idée du film, public, CTA voulu"),
    modele: z.string().optional().describe("lancement, explainer, entreprise, social, temoignage, annonce, ou un modèle personnel (perso-…, fichiers de mes-modeles/)"),
    format: z.enum(["16:9", "4:5", "1:1", "9:16"]).optional(),
    maquettes: z.enum(["plat", "3d"]).optional(),
    voix: z.string().optional().describe("Voix off, par exemple mac:Thomas ou elevenlabs:<id> ; absent = sans voix"),
    duree: z.union([z.literal("auto"), z.number().min(15).max(120)]).optional().describe("Durée visée en secondes (15 à 120), ou auto (bornes du modèle)"),
    marque: z.string().optional().describe("Slug d'un kit de marque (lister_marques) : le film part de sa charte et de ses faits, sans étude de site"),
    briefGuide: z.object({ histoire: z.string().optional(), rythme: z.string().optional(), look: z.string().optional(), fin: z.string().optional() }).optional()
      .describe("Brief guidé : histoire du début à la fin, durée et rythme, look, fin (phrase finale, appel à l'action)"),
    garderVoix: z.boolean().optional().describe("Voix off : ne pas raccourcir les voix quand le film dépasse la durée visée (comme ms voix --garder-voix)"),
    ajusterScenes: z.boolean().optional().describe("Voix déjà courtes et film trop long : retirer la scène proposée et fondre sa voix dans une voisine (ms voix --ajuster-scenes)"),
  },
}, async ({ dossier: d, brief, modele, format, maquettes, voix, duree, marque, briefGuide, garderVoix, ajusterScenes }) => {
  const dir = dossierDe(d);
  if (marque) {
    const m = await import("../src/marques/marque");
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, "etude.json"))) m.etudeDepuisMarque(marque, dir, undefined, { titre: m.lireMarque(marque).nom, brief: brief ?? "" });
  }
  const p = join(dir, "projet.json");
  let projet = existsSync(p) ? JSON.parse(lire(p)) : {};
  if (format) projet.format = format;
  if (maquettes) projet.maquettes = maquettes;
  if (duree !== undefined) projet.duree = duree;
  if (modele) projet = (await import("../src/modeles-perso")).poserModele(projet, modele);
  if (marque) projet.marque = marque;
  if (briefGuide) projet.briefGuide = (await import("../src/storyboard/brief")).lireBriefGuide(briefGuide);
  if (voix) { const [moteur, ...n] = voix.split(":"); projet.voixOff = { moteur, voix: n.join(":") || "Thomas" }; }
  writeFileSync(p, JSON.stringify(projet, null, 2));
  await genererStoryboard(dir, brief ?? "");
  // Voix off : synthèse, puis voix raccourcies (sauf garderVoix) ou scène retirée (ajusterScenes) ; les messages, erreurs
  // comprises, reviennent avec le storyboard.
  let messages: string[] = [];
  if (projet.voixOff) {
    const { voixEtDuree } = await import("../src/voix/apres");
    messages = (await voixEtDuree(dir, { garderVoix, ajusterScenes }).catch((e) => ({ messages: [`voix non synthétisées : ${String((e as Error)?.message ?? e).slice(0, 300)}`] }))).messages;
  }
  const storyboard = lire(join(dossierDe(d), "STORYBOARD.md"));
  return texte(messages.length ? `${storyboard}\n\nVoix off :\n${messages.map((m) => `- ${m.trim()}`).join("\n")}` : storyboard);
});

// « Apporte ton modèle » par MCP (lot 0.1 de l'app publique ; le modèle du client, Claude ou un autre) : le modèle qui pilote
// écrit lui-même ce que le moteur demanderait à un modèle, et le moteur contrôle sa réponse. Branche « mcp » : projet.json « claude » ou MS_CLAUDE=mcp.
const action = z.enum(["storyboard", "retouche", "libre"]).describe("storyboard (charte d'abord pour un projet sans site), retouche d'une scène, scène libre (code TSX)");
const cible = {
  position: z.number().int().min(1).optional().describe("Retouche ou scène libre : numéro de la scène (1 = la première)"),
  demande: z.string().min(3).max(500).optional().describe("Retouche : la demande, en langage courant"),
};

serveur.registerTool("consigne_claude", {
  description: "Mode « apporte ton modèle » : rend la consigne que le moteur enverrait au modèle pour cette action (route, prompt complet, images à lire). Écris la réponse demandée, puis passe-la à soumettre_reponse.",
  inputSchema: { dossier, action, ...cible },
}, async ({ dossier: d, action: a, position, demande }) => {
  const { consigneClaude } = await import("../src/claude/pilote");
  try {
    const c = await consigneClaude(dossierDe(d), a, { position, demande });
    return texte(`Route : ${c.route}${c.images.length ? `\nImages à lire : ${c.images.join(", ")}` : ""}\n\n${c.prompt}`);
  } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("soumettre_reponse", {
  description: "Mode « apporte ton modèle » : soumet ta réponse à la consigne d'une route. Le moteur la contrôle (schéma, chiffres sourcés, mots bannis, mise en page, compilateur) : acceptée, refusée avec la raison (corrige et soumets de nouveau), ou une autre consigne attend (demande-la avec consigne_claude).",
  inputSchema: { dossier, action, route: z.enum(["storyboard", "retouche", "libre", "charte"]).describe("La route donnée par consigne_claude"), reponse: z.string().min(2), ...cible },
}, async ({ dossier: d, action: a, route, reponse, position, demande }) => {
  const { soumettreReponse } = await import("../src/claude/pilote");
  const r = await soumettreReponse(dossierDe(d), a, route, reponse, { position, demande });
  const corps = `${r.etat === "fait" ? "Acceptée" : r.etat === "suite" ? "Suite" : "Refusée"} : ${r.message}${r.aRelire?.length ? `\nImages de l'aperçu à regarder : ${r.aRelire.join(", ")}` : ""}`;
  return r.etat === "refus" ? erreur(corps) : texte(corps);
});

serveur.registerTool("lire_storyboard", {
  description: "Rend storyboard.json (à modifier puis renvoyer par modifier_storyboard) et STORYBOARD.md.",
  inputSchema: { dossier },
}, async ({ dossier: d }) => {
  const f = join(dossierDe(d), "storyboard.json");
  if (!existsSync(f)) return erreur("pas de storyboard.json : lancer proposer_storyboard d'abord");
  return texte(`${lire(f)}\n\n${lire(join(dossierDe(d), "STORYBOARD.md"))}`);
});

serveur.registerTool("modifier_storyboard", {
  description: "Remplace storyboard.json par une version corrigée (objet complet {da, scenes}). Valide le schéma et allonge les scènes trop courtes pour leurs textes.",
  inputSchema: { dossier, storyboard: z.record(z.string(), z.unknown()) },
}, async ({ dossier: d, storyboard }) => {
  let pret;
  try { pret = preparerFilm(storyboard); } catch (e) { return erreur((e as Error).message); }
  writeFileSync(join(dossierDe(d), "storyboard.json"), JSON.stringify(pret.film, null, 2));
  const md = storyboardMarkdown(pret.film, pret.ajustements);
  writeFileSync(join(dossierDe(d), "STORYBOARD.md"), md);
  return texte(md);
});

serveur.registerTool("ecrire_scene_libre", {
  description: "Fait écrire par ton modèle une scène sur mesure (code TSX avec le kit ms-kit) quand aucun gabarit ne convient : la scène à la position donnée devient une scène libre, contrôlée (compilateur protégé, chiffres sourcés, mise en page dans les 4 formats, relecture visuelle si le modèle lit les images), 4 essais au plus. Compte 1 à 3 minutes. Un seul rendu à la fois sur la machine.",
  inputSchema: {
    dossier,
    position: z.number().int().min(1).describe("Numéro de la scène (1 = la première)"),
    intention: z.string().min(10).max(600).describe("Ce que la scène montre concrètement, avec les textes à afficher tirés du site ou du brief"),
    inserer: z.boolean().optional().describe("Vrai : nouvelle scène insérée avant la position, au lieu de remplacer celle-ci"),
  },
}, async ({ dossier: d, position, intention, inserer }) => {
  const dir = dossierDe(d);
  if (!existsSync(join(dir, "storyboard.json"))) return erreur("pas de storyboard.json : lancer proposer_storyboard d'abord");
  const r = Bun.spawnSync([...MOTEUR, "libre", dir, String(position), intention, ...(inserer ? ["--inserer"] : [])],
    { cwd: TRAVAIL, stdout: "pipe", stderr: "pipe" });
  const sortie = `${r.stdout.toString()}${r.stderr.toString()}`.trim();
  if (r.exitCode !== 0) return erreur(`scène libre impossible :\n${sortie.split("\n").slice(-8).join("\n")}`);
  return texte(`${sortie.split("\n").slice(-6).join("\n")}\n\n${lire(join(dir, "STORYBOARD.md"))}`);
});

serveur.registerTool("demander_modification", {
  description: "Modifie une scène en le disant (« titre plus court », « remplace l'étiquette par… ») : le modèle réécrit la scène, contrôlée (chiffres sourcés, mise en page) ; une scène libre repasse par sa boucle d'écriture. La version d'avant est gardée (annuler_modification). Les demandes de format, voix ou musique passent par les autres outils.",
  inputSchema: { dossier, position: z.number().int().min(1), demande: z.string().min(3).max(500) },
}, async ({ dossier: d, position, demande }) => {
  const { modifierScene } = await import("../src/storyboard/demande");
  try {
    const r = await modifierScene(dossierDe(d), position - 1, demande);
    return texte(`Scène ${position} modifiée (essai ${r.essais}) :\n${JSON.stringify(r.scene, null, 2)}`);
  } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("annuler_modification", {
  description: "Remet le storyboard tel qu'il était avant la dernière modification demandée.",
  inputSchema: { dossier },
}, async ({ dossier: d }) => {
  const { annulerDerniere } = await import("../src/storyboard/demande");
  try { return texte(annulerDerniere(dossierDe(d))); } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("lister_marques", {
  description: "Kits de marque (marques/<slug>/marque.json) : charte, logo, polices, ton, voix, musique, faits validés. Un film peut partir d'une marque sans étude de site (proposer_storyboard avec marque).",
  inputSchema: {},
}, async () => {
  const { listerMarques } = await import("../src/marques/marque");
  return texte(JSON.stringify(listerMarques().map(({ slug, marque }) => ({ slug, nom: marque.nom, ton: marque.ton, faits: marque.faits })), null, 2));
});

serveur.registerTool("enregistrer_marque", {
  description: "Enregistre l'étude d'un film (charte, logo, polices) comme kit de marque réutilisable. Faits et ton s'ajoutent ensuite (ms marque fait).",
  inputSchema: { dossier, slug: z.string().regex(/^[a-z0-9-]+$/) },
}, async ({ dossier: d, slug }) => {
  const { marqueDepuisEtude } = await import("../src/marques/marque");
  try { return texte(`Marque « ${marqueDepuisEtude(dossierDe(d), slug).nom} » enregistrée (${slug}).`); } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("generer_media", {
  description: "Génère 3 candidats pour une scène image (Gemini Image, 0,03 $ l'image) ou vidéo (plan Seedance 480p, environ 0,09 $ les 5 s), d'après la scène et la charte. Plafond de 0,50 € par film, images et plans ensemble. Puis choisir_media.",
  inputSchema: { dossier, position: z.number().int().min(1), type: z.enum(["image", "plan"]), intention: z.string().max(400).optional() },
}, async ({ dossier: d, position, type, intention }) => {
  const { genererPourScene } = await import("../src/medias/integrer");
  try {
    const c = await genererPourScene(dossierDe(d), position - 1, type, { intention });
    return texte(`Candidats (${c.cout.toFixed(2)} €) :\n${c.fichiers.join("\n")}`);
  } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("choisir_media", {
  description: "La scène image ou vidéo prend le candidat choisi (chemin rendu par generer_media).",
  inputSchema: { dossier, position: z.number().int().min(1), chemin: z.string() },
}, async ({ dossier: d, position, chemin }) => {
  const { choisirCandidat } = await import("../src/medias/generer");
  try { choisirCandidat(dossierDe(d), position - 1, chemin); return texte(`Scène ${position} : ${chemin}`); } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("analyser_reference", {
  description: "Pose un film de référence (fichier ou lien, téléchargé par yt-dlp) : coupes et durées par ffmpeg, images clés lues par ton modèle (il doit lire les images), fiche reference.md (accroche, ordre des plans, durées, transitions, ce qui reste, ce qui se remplace). Le storyboard suivant suit la fiche.",
  inputSchema: { dossier, source: z.string().min(3) },
}, async ({ dossier: d, source }) => {
  const { poserReference } = await import("../src/reference/integrer");
  try {
    await poserReference(dossierDe(d), source);
    return texte(lire(join(dossierDe(d), "reference", "reference.md")));
  } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("poser_facecam", {
  description: "Pose une prise face caméra (fichier mp4 ou mov) dans un film : transcription whisper, silences et hésitations coupés, mots-clés animés et inserts d'écran posés sur les mots, sous-titres recalés. La scène s'insère avant la fin.",
  inputSchema: { dossier, prise: z.string().describe("Chemin absolu de la prise"), insert: z.string().optional().describe("Image du film montrée aux inserts (captures/desktop.png par défaut)") },
}, async ({ dossier: d, prise, insert }) => {
  const { poserFacecam } = await import("../src/facecam/integrer");
  try { const r = await poserFacecam(dossierDe(d), prise, { insert }); return texte(`Prise de ${r.dureeSource.toFixed(1)} s montée en ${r.duree.toFixed(1)} s, ${r.reperes} repère(s).\n\n${lire(join(dossierDe(d), "STORYBOARD.md"))}`); }
  catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("doubler_film", {
  description: "Double un film dans une autre langue : copie <dossier>-<langue>, textes traduits par ton modèle sans changer les durées (15 % de tolérance), chiffres gardés, voix de la langue, contrôle de mise en page. Le rendu se lance ensuite avec rendre_film sur la copie.",
  inputSchema: { dossier, langue: z.enum(["fr", "en", "es", "de", "it"]) },
}, async ({ dossier: d, langue }) => {
  const { doubler } = await import("../src/langue/doublage");
  try { return texte(`Version prête : ${await doubler(dossierDe(d), langue)}`); } catch (e) { return erreur((e as Error).message); }
});

serveur.registerTool("rendre_film", {
  description: "Étape 3, après accord sur le storyboard. Lance le rendu MP4 en arrière-plan (environ 1 s de calcul par seconde de film) ; suivre avec statut_rendu. Musique seulement si Alexis l'a choisie.",
  inputSchema: {
    dossier,
    musique: z.string().optional().describe("Nom d'une piste du catalogue (lister_musiques), ou « generee » : musique originale Lyria (0,04 à 0,08 $, plafond 0,25 $ par film) ; crédit écrit dans CREDITS.txt"),
    humeur: z.string().max(120).optional().describe("Avec musique generee : le caractère voulu (ex. électro légère, piano calme)"),
    format: z.enum(["16:9", "4:5", "1:1", "9:16"]).optional().describe("4:5 LinkedIn, 1:1 carré, 9:16 Reels et TikTok"),
    qualite: z.enum(["720p", "1080p", "4k"]).optional().describe("1080p par défaut ; 4k pour un écran géant, 720p pour un envoi léger"),
    sousTitres: z.boolean().optional().describe("Sous-titres animés de la voix off (et film.srt, film.vtt)"),
    bruitages: z.boolean().optional().describe("Bruitages : whoosh aux transitions, pops, impacts, montée vers la fin"),
    moteur: z.enum(["serveur", "web"]).optional().describe("serveur (défaut) : @remotion/renderer ; web : rendu dans une page Chrome, comme la version web (sans anti-tremblement ni contrôle de mise en page)"),
  },
}, async ({ dossier: d, musique, humeur, format, qualite, sousTitres, bruitages, moteur }) => {
  if (musique && musique !== "generee" && !lireMusiques()[musique]) return erreur(`musique inconnue « ${musique} » ; au choix : ${Object.keys(lireMusiques()).join(", ")}`);
  const dir = dossierDe(d);
  if (!existsSync(join(dir, "storyboard.json"))) return erreur("pas de storyboard.json");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rendu.debut"), new Date().toISOString());
  const journal = openSync(join(dir, "rendu.log"), "w");
  spawn(MOTEUR[0], [...MOTEUR.slice(1), "rendre", dir, ...(musique ? ["--musique", musique] : []), ...(humeur ? ["--humeur", humeur] : []), ...(format ? ["--format", format] : []), ...(qualite ? ["--qualite", qualite] : []), ...(sousTitres === undefined ? [] : [sousTitres ? "--sous-titres" : "--sans-sous-titres"]), ...(bruitages === undefined ? [] : [bruitages ? "--bruitages" : "--sans-bruitages"]), ...(moteur === "web" ? ["--moteur", "web"] : [])], { cwd: TRAVAIL, detached: true, stdio: ["ignore", journal, journal] }).unref();
  const f = film.parse(JSON.parse(lire(join(dir, "storyboard.json"))));
  return texte(`Rendu lancé : ${(dureeFilmImages(f) / FPS).toFixed(1)} s de film. Suivre avec statut_rendu.`);
});

serveur.registerTool("lister_musiques", {
  description: "Catalogue des musiques (musiques/musiques.json) : nom, titre, caractère, crédit. Aucune n'est mise sans choix d'Alexis.",
  inputSchema: {},
}, async () => texte(JSON.stringify(lireMusiques(), null, 2)));

serveur.registerTool("statut_rendu", {
  description: "Où en est le rendu : en cours (dernière ligne du journal), fini (chemins du MP4 et de la planche d'images) ou en échec.",
  inputSchema: { dossier },
}, async ({ dossier: d }) => {
  const dir = dossierDe(d);
  const debut = join(dir, "rendu.debut");
  const resultat = join(dir, "rendu.json");
  if (!existsSync(debut)) return erreur("aucun rendu lancé");
  if (existsSync(resultat) && statSync(resultat).mtimeMs >= statSync(debut).mtimeMs) {
    const r = lireFicheRendu(resultat) as { problemes: string[] };
    return texte(JSON.stringify({ etat: r.problemes.length ? "échec" : "fini", ...r, planche: join(dir, "planche.png") }, null, 2));
  }
  const log = existsSync(join(dir, "rendu.log")) ? lire(join(dir, "rendu.log")).trim().split("\n") : [];
  const derniere = log.at(-1) ?? "";
  if (/error|ÉCHEC/i.test(log.join("\n"))) return erreur(`échec : ${log.slice(-8).join("\n")}`);
  return texte(`en cours : ${derniere}`);
});

await serveur.connect(new StdioServerTransport());
