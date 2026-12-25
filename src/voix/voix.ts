// Voix off : synthèse des textes de voix du storyboard, par les voix du Mac (say, gratuit, local) ou par ElevenLabs
// (avec la clé saisie dans les réglages de l'app, ou ELEVENLABS_API_KEY depuis les sources). Un fichier par texte, nommé par son empreinte : un texte inchangé
// n'est pas resynthétisé. La durée de chaque voix est écrite dans le storyboard, et les scènes s'allongent si besoin.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Film } from "../film/schema";
import { preparerFilm } from "../rendu/preparer";
import { storyboardMarkdown } from "../storyboard/generer";
import { ecrireSiChange } from "../fichiers";
import { programme, RACINE } from "../chemins";
import { modePublic } from "../forfait/cle";
import { noterCouts } from "../couts";
import { coutVoixUsd, MODELE_ELEVENLABS } from "./elevenlabs";
import { voixParDefaut } from "./gratuite";
import { langueDuFilm } from "./langue-film";

export type VoixDispo = { nom: string; langue: string };

export function lireVoixMac(sortie: string): VoixDispo[] {
  const vues = new Set<string>();
  const voix: VoixDispo[] = [];
  for (const ligne of sortie.split("\n")) {
    const gauche = ligne.split("#")[0].trim();
    const langue = gauche.match(/([a-z]{2}_[A-Z]{2})$/)?.[1];
    if (!langue) continue;
    const nom = gauche.replace(/\s+[a-z]{2}_[A-Z]{2}$/, "").replace(/\s*\(.*\)$/, "").trim();
    if (!nom || vues.has(`${nom}|${langue}`)) continue;
    vues.add(`${nom}|${langue}`);
    voix.push({ nom, langue });
  }
  return voix;
}

export function commandeSay(texte: string, voix: string, sortie: string): string[] {
  return ["say", "-v", voix, "-r", "175", "-o", sortie, texte];
}


/**
 * Clé ElevenLabs de l'utilisateur : celle saisie dans les réglages de l'app (MS_CLE_ELEVENLABS, posée par le processus
 * principal). Depuis les sources seulement, ELEVENLABS_API_KEY de l'environnement ou du .env.
 */
export function cleElevenLabs(env: Record<string, string | undefined> = process.env): string | null {
  if (env.MS_CLE_ELEVENLABS) return env.MS_CLE_ELEVENLABS;
  if (modePublic(env)) return null;
  if (env.ELEVENLABS_API_KEY) return env.ELEVENLABS_API_KEY;
  const fichier = join(RACINE, ".env");
  if (!existsSync(fichier)) return null;
  const m = readFileSync(fichier, "utf8").match(/^ELEVENLABS_API_KEY=(.+)$/m);
  return m?.[1].trim().replace(/^["']|["']$/g, "") || null;
}

export const SANS_CLE_ELEVENLABS = "ElevenLabs : aucune clé enregistrée. Ajoute la tienne dans Réglages › Voix, ou choisis une autre voix.";

export async function listerVoix(): Promise<{ mac: VoixDispo[]; elevenlabs: { id: string; nom: string }[] }> {
  // `say` n'existe que sur le Mac : ailleurs (Windows, lot 0.6), pas de voix du système, la voix gratuite prend le relais.
  const mac = process.platform === "darwin" ? lireVoixMac(Bun.spawnSync(["say", "-v", "?"]).stdout.toString()) : [];
  const cle = cleElevenLabs();
  let elevenlabs: { id: string; nom: string }[] = [];
  // Sans clé à soi, en version publique : les voix ElevenLabs du compte du service, s'il y en a un.
  if (!cle && modePublic()) {
    const { MS_WORKER_URL: url, MS_WORKER_JETON: jeton } = process.env;
    const r = url && jeton ? await fetch(`${url.replace(/\/$/, "")}/v1/voix`, { headers: { authorization: `Bearer ${jeton}` } }).catch(() => null) : null;
    if (r?.ok) elevenlabs = (((await r.json()) as { voix?: { id: string; nom: string }[] }).voix ?? []).map((v) => ({ id: v.id, nom: v.nom }));
    return { mac, elevenlabs };
  }
  if (cle) {
    const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": cle } }).catch(() => null);
    if (r?.ok) elevenlabs = ((await r.json()).voices ?? []).map((v: { voice_id: string; name: string }) => ({ id: v.voice_id, nom: v.name }));
  }
  return { mac, elevenlabs };
}

function dureeAudio(fichier: string): number {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", fichier]);
  return Math.round(Number(r.stdout.toString().trim()) * 100) / 100;
}

async function synthetiser(texte: string, moteur: MoteurVoix, voix: string, sortie: string) {
  // Voix gratuite (Piper) : synthétisée dans la fenêtre du studio (web ou app), qui dépose les fichiers voix/<clé>.wav
  // avant de lancer ce travail ; ici, seulement relire et dater. Fichier absent : le studio n'est pas passé par là.
  if (moteur === "gratuite") throw new Error("voix gratuite : synthétisée dans la fenêtre du studio (l'app de bureau ou le studio web), pas en ligne de commande ; sur le Mac, choisir une voix du Mac ou ElevenLabs");
  if (moteur === "mac") {
    const aiff = `${sortie}.aiff`;
    const r = Bun.spawnSync(commandeSay(texte, voix, aiff));
    if (r.exitCode !== 0) throw new Error(`say a échoué avec la voix « ${voix} » : ${r.stderr.toString().slice(0, 200)}`);
    const c = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", aiff, "-ar", "48000", "-ac", "1", sortie]);
    rmSync(aiff, { force: true });
    if (c.exitCode !== 0) throw new Error("conversion de la voix impossible");
    return;
  }
  const cle = cleElevenLabs();
  if (!cle && modePublic() && process.env.MS_WORKER_URL) return synthetiserParService(texte, voix, sortie);
  if (!cle) throw new Error(SANS_CLE_ELEVENLABS);
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voix}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": cle, "content-type": "application/json" },
    body: JSON.stringify({ text: texte, model_id: "eleven_multilingual_v2" }),
  });
  if (!r.ok) throw new Error(`ElevenLabs : ${r.status} ${(await r.text()).slice(0, 200)}`);
  const mp3 = `${sortie}.mp3`;
  writeFileSync(mp3, Buffer.from(await r.arrayBuffer()));
  const c = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", mp3, "-ar", "48000", "-ac", "1", sortie]);
  rmSync(mp3, { force: true });
  if (c.exitCode !== 0) throw new Error("conversion de la voix impossible");
}

/**
 * Version publique (lot 0.5) : ElevenLabs par le service MotionStudio (route du lot W6, crédits, clé gardée par le
 * service). Clé d'idempotence comme dans le studio web (voix-projet.ts) : `voix-<empreinte>-elevenlabs`.
 */
async function synthetiserParService(texte: string, voix: string, sortie: string) {
  const { syntheseService } = await import("./voix-projet");
  const { MS_WORKER_URL: url, MS_WORKER_JETON: jeton } = process.env;
  if (!url || !jeton) throw new Error("ElevenLabs : aucun service réglé (Réglages › Service) pour les voix ElevenLabs");
  const cle = sortie.split(/[\\/]/).pop()!.replace(/\.wav$/, "");
  // La langue ne sert qu'à la voix gratuite (MeloTTS) : ElevenLabs Multilingual la déduit du texte.
  const v = await syntheseService(url, jeton, "elevenlabs").synthetiser(texte, voix, { langue: "fr", idempotence: `voix-${cle}-elevenlabs` });
  const mp3 = `${sortie}.mp3`;
  writeFileSync(mp3, Buffer.from(await v.audio.arrayBuffer()));
  const c = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", mp3, "-ar", "48000", "-ac", "1", sortie]);
  rmSync(mp3, { force: true });
  if (c.exitCode !== 0) throw new Error("conversion de la voix impossible");
}

/** Coût d'une voix ElevenLabs dans couts.json (prix au caractère, le même que celui que compte le service). */
export function noterCoutVoix(dossier: string, texte: string): void {
  noterCouts(dossier, {
    quoi: `voix ${texte.length} caractères`, poste: "voix", fournisseur: !cleElevenLabs() && modePublic() ? `service:${MODELE_ELEVENLABS}` : `elevenlabs:${MODELE_ELEVENLABS}`,
    cout: coutVoixUsd(texte), devise: "USD",
  });
}

/** Clé du fichier d'une voix : empreinte de « moteur|voix|texte dit ». Commune au Mac, au studio web et aux dépôts de la fenêtre. */
export const cleVoix = (moteur: string, voix: string, dit: string) => createHash("sha1").update(`${moteur}|${voix}|${dit}`).digest("hex").slice(0, 12);

/**
 * Voix à poser avant `voixDuFilm` quand la synthèse se fait dans la fenêtre du studio (voix gratuite, lot 0.6) : pour
 * chaque scène parlée, la clé du fichier, le texte dit (lexique appliqué) et la langue ; `present` si le fichier existe.
 */
export async function voixADire(dossier: string, reglage?: Film["voixOff"]): Promise<{ langue: string; voix: { cle: string; dit: string; present: boolean }[] }> {
  const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
  if (reglage) brut.voixOff = reglage;
  const { film: f } = preparerFilm(brut);
  const r = f.voixOff ?? voixParDefaut();
  const langue = langueDuFilm(dossier);
  const { appliquerLexique, lexiqueParDefaut } = await import("./prononciation");
  const lexique = langue === "fr" ? lexiqueParDefaut() : [];
  const voix = [];
  for (const sc of f.scenes) {
    if (!sc.voix?.texte) continue;
    const dit = appliquerLexique(sc.voix.texte, lexique);
    const cle = cleVoix(r.moteur, r.voix, dit);
    voix.push({ cle, dit, present: existsSync(join(dossier, "voix", `${cle}.wav`)) });
  }
  return { langue, voix };
}

// Synthétise toutes les voix du storyboard d'un dossier, puis réécrit le storyboard (fichiers, durées, scènes allongées).
export type MoteurVoix = NonNullable<Film["voixOff"]>["moteur"];
export type Synthetiseur = (texte: string, moteur: MoteurVoix, voix: string, sortie: string) => Promise<void>;

export async function voixDuFilm(dossier: string, reglage?: Film["voixOff"], o: { synthetiser?: Synthetiseur } = {}): Promise<{ film: Film; synthetisees: number }> {
  const brut = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8"));
  if (reglage) brut.voixOff = reglage;
  const { film: f } = preparerFilm(brut);
  const r = f.voixOff ?? voixParDefaut();
  mkdirSync(join(dossier, "voix"), { recursive: true });
  // Langue des sous-titres (whisper) : celle du projet (lot 3.3), sinon celle du site, sinon le français.
  const langue = langueDuFilm(dossier);
  // Lexique de prononciation (français) : appliqué au seul texte dit, jamais au storyboard ni aux sous-titres.
  const { appliquerLexique, lexiqueParDefaut } = await import("./prononciation");
  const lexique = langue === "fr" ? lexiqueParDefaut() : [];
  const synth = o.synthetiser ?? synthetiser;
  let synthetisees = 0;
  const scenes = [];
  for (const sc of f.scenes) {
    if (!sc.voix?.texte) { scenes.push(sc); continue; }
    // Empreinte du texte dit : une entrée de lexique ajoutée refait les voix qu'elle touche, et elles seules.
    const dit = appliquerLexique(sc.voix.texte, lexique);
    const cle = cleVoix(r.moteur, r.voix, dit);
    const relatif = `voix/${cle}.wav`;
    const fichier = join(dossier, relatif);
    if (!existsSync(fichier)) {
      await synth(dit, r.moteur, r.voix, fichier);
      if (r.moteur === "elevenlabs") noterCoutVoix(dossier, dit);
      synthetisees++;
    }
    const duree = dureeAudio(fichier);
    // Sous-titres (lot 2.4) : temps de chaque mot, par whisper, en cache à côté de la voix.
    const mots = f.sousTitres ? (await import("./mots")).motsDeVoix(sc.voix.texte, fichier, join(dossier, `voix/${cle}.mots.json`), duree, langue) : undefined;
    scenes.push({ ...sc, voix: { texte: sc.voix.texte, fichier: relatif, duree, ...(mots ? { mots } : {}) } });
  }
  const { film: final, ajustements } = preparerFilm({ ...f, voixOff: r, scenes });
  // Rien de réécrit quand rien ne change (voix déjà synthétisées, durées identiques).
  ecrireSiChange(join(dossier, "storyboard.json"), JSON.stringify(final, null, 2));
  ecrireSiChange(join(dossier, "STORYBOARD.md"), storyboardMarkdown(final, ajustements));
  return { film: final, synthetisees };
}
