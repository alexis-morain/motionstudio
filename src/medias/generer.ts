// Images et plans générés (lot 5.4) : prompt sobre construit depuis l'intention de la scène et la charte, trois candidats
// rangés par empreinte (jamais écrasés), coût écrit dans couts.json (poste « images », 0,50 € par film), choix du candidat.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { ajouterPoste, ecrireCouts, lireCouts, verifierPlafond } from "../couts";
import { dureePlanValide, ErreurLotPartiel, fournisseurMediaParDefaut, type FormatMedia, type FournisseurMedia } from "./fournisseur";
import { programme } from "../chemins";

export { appliquerCandidat, promptMedia, styleDepuisTon, type CharteMedia, type DemandeCandidats } from "./prompt-media";
import { appliquerCandidat, promptMedia, type DemandeCandidats } from "./prompt-media";

export function empreinteMedia(type: "image" | "plan", prompt: string, format: FormatMedia, duree = 0): string {
  return createHash("sha1").update(`${type}|${format}|${duree}|${prompt.trim()}`).digest("hex").slice(0, 12);
}

/** Premier numéro k libre pour cette empreinte : un candidat existant n'est jamais écrasé. */
export function prochainIndice(dossierGenere: string, empreinte: string): number {
  if (!existsSync(dossierGenere)) return 1;
  let max = 0;
  for (const f of readdirSync(dossierGenere)) {
    const m = new RegExp(`^${empreinte}-(\\d+)\\.`).exec(f);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

function enregistrerCout(dossier: string, quoi: string, fournisseur: string, cout: number): void {
  ecrireCouts(dossier, ajouterPoste(lireCouts(dossier), { quoi, poste: "images", fournisseur, cout, devise: "EUR" }));
}

/** Ré-encode avec une image clé toutes les 15 images : sinon le rendu d'une scène vidéo est très lent (CLAUDE.md). */
export function reencoderPlan(brut: string, sortie: string): void {
  const tmp = `${sortie}.tmp.mp4`;
  const r = Bun.spawnSync([programme("ffmpeg"), "-v", "error", "-y", "-i", brut, "-an", "-c:v", "libx264", "-g", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp]);
  if (r.exitCode !== 0) throw new Error(`ffmpeg n'a pas ré-encodé le plan : ${r.stderr.toString().slice(0, 300)}`);
  renameSync(tmp, sortie);
}

export type Candidats = { fichiers: string[]; cout: number; prompt: string };

export async function candidatsImage(
  dossier: string,
  scene: DemandeCandidats,
  deps: { fournisseur?: FournisseurMedia } = {},
): Promise<Candidats> {
  const f = deps.fournisseur ?? fournisseurMediaParDefaut();
  const n = scene.n ?? 3;
  const format = scene.format ?? "16:9";
  const prompt = promptMedia({ intention: scene.intention, charte: scene.charte, format, type: "image" });
  verifierPlafond(lireCouts(dossier), "images", f.prixImage(n)); // refus avant l'appel
  const emp = empreinteMedia("image", prompt, format);
  const rep = join(dossier, "images", "generees");
  mkdirSync(rep, { recursive: true });
  const g = await f.genererImage({ prompt, format, n, racine: join(rep, emp), depuis: prochainIndice(rep, emp) }).catch((e) => {
    // Lot interrompu : les images déjà livrées sont payées, leur coût est noté avant de remonter l'erreur.
    if (e instanceof ErreurLotPartiel) enregistrerCout(dossier, `${e.deja.fichiers.length} image(s), lot interrompu : ${scene.intention.slice(0, 60)}`, e.deja.fournisseur, e.deja.cout);
    throw e;
  });
  enregistrerCout(dossier, `${g.fichiers.length} image(s) : ${scene.intention.slice(0, 60)}`, g.fournisseur, g.cout);
  return { fichiers: g.fichiers.map((x) => x.slice(dossier.length + 1)), cout: g.cout, prompt };
}

export async function candidatsPlan(
  dossier: string,
  scene: DemandeCandidats,
  deps: { fournisseur?: FournisseurMedia; reencoder?: (brut: string, sortie: string) => void } = {},
): Promise<Candidats> {
  const f = deps.fournisseur ?? fournisseurMediaParDefaut();
  const reencoder = deps.reencoder ?? reencoderPlan;
  const n = scene.n ?? 3;
  const format = scene.format ?? "16:9";
  const duree = dureePlanValide(scene.duree ?? 5);
  const prompt = promptMedia({ intention: scene.intention, charte: scene.charte, format, type: "plan" });
  verifierPlafond(lireCouts(dossier), "images", f.prixPlan(duree, n)); // refus avant l'appel
  const emp = empreinteMedia("plan", prompt, format, duree);
  const rep = join(dossier, "videos", "generees");
  mkdirSync(rep, { recursive: true });
  const depuis = prochainIndice(rep, emp);
  const g = await f.genererPlan({ prompt, format, duree, n, racine: join(rep, emp), depuis }).catch((e) => {
    // Lot interrompu : les plans déjà livrés sont payés ; coût noté, plans bruts gardés (réencodés au prochain essai).
    if (e instanceof ErreurLotPartiel) enregistrerCout(dossier, `${e.deja.fichiers.length} plan(s) de ${duree} s, lot interrompu : ${scene.intention.slice(0, 60)}`, e.deja.fournisseur, e.deja.cout);
    throw e;
  });
  const finals: string[] = [];
  g.fichiers.forEach((brut, i) => {
    const final = join(rep, `${emp}-${depuis + i}.mp4`);
    reencoder(brut, final);
    if (brut !== final && existsSync(brut)) unlinkSync(brut);
    finals.push(final);
  });
  enregistrerCout(dossier, `${finals.length} plan(s) de ${duree} s : ${scene.intention.slice(0, 60)}`, g.fournisseur, g.cout);
  return { fichiers: finals.map((x) => x.slice(dossier.length + 1)), cout: g.cout, prompt };
}

export function choisirCandidat(dossier: string, indexScene: number, chemin: string): void {
  const propre = normalize(chemin);
  if (propre.startsWith("..") || propre.startsWith("/") || !existsSync(join(dossier, propre))) {
    throw new Error(`candidat introuvable dans le dossier du film : ${chemin}`);
  }
  const f = join(dossier, "storyboard.json");
  const sb = JSON.parse(readFileSync(f, "utf8"));
  writeFileSync(f, JSON.stringify(appliquerCandidat(sb, indexScene, propre), null, 2));
}
