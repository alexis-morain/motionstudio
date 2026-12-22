// Images et plans générés pour une scène du film (lot 5.4) : prompt tiré de la scène et de la charte, 3 candidats
// (plafond de 0,50 € par film, images et plans ensemble), rangés et listés dans generes.json pour le studio.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Film } from "../film/schema";
import { candidatsImage, candidatsPlan } from "./generer";
import { charteDe, intentionDe, type Generes } from "./prompt-media";

export { charteDe, intentionDe, type Generes } from "./prompt-media";
import type { FournisseurMedia } from "./fournisseur";

export const lireGeneres = (dossier: string): Generes => (existsSync(join(dossier, "generes.json")) ? JSON.parse(readFileSync(join(dossier, "generes.json"), "utf8")) : {});

export async function genererPourScene(dossier: string, index: number, type: "image" | "plan", options: { intention?: string; fournisseur?: FournisseurMedia } = {}) {
  const f = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")) as Film;
  const etude = existsSync(join(dossier, "etude.json")) ? JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8")) : {};
  const intention = options.intention?.trim() || intentionDe(f, index);
  const demande = { intention, charte: charteDe(f, etude.ton), format: f.format, n: 3, duree: Math.min(8, Math.max(4, Math.round(f.scenes[index]?.duree ?? 5))) };
  const c = type === "image" ? await candidatsImage(dossier, demande, { fournisseur: options.fournisseur }) : await candidatsPlan(dossier, demande, { fournisseur: options.fournisseur });
  writeFileSync(join(dossier, "generes.json"), JSON.stringify({ ...lireGeneres(dossier), [String(index)]: { type, fichiers: c.fichiers, prompt: c.prompt, date: new Date().toISOString() } }, null, 2));
  return c;
}
