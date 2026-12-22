// Détection des coupes d'une vidéo de référence par ffmpeg (scène > seuil + showinfo).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { programme } from "../chemins";

// Les parties pures (types, coupes → plans) sont dans plans.ts, que le studio web importe aussi (sans disque).
export * from "./plans";
import type { Plan, PlanImage } from "./plans";
import { fusionnerPlansCourts, lireCoupes, plansDepuisCoupes, SEUIL_COUPE } from "./plans";

export function dureeVideo(fichier: string): number {
  const r = Bun.spawnSync([programme("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", fichier]);
  const d = Number(r.stdout.toString().trim());
  if (r.exitCode !== 0 || !Number.isFinite(d) || d <= 0) throw new Error(`durée illisible : ${fichier}`);
  return d;
}

export function coupesFfmpeg(fichier: string, seuil = SEUIL_COUPE): number[] {
  const r = Bun.spawnSync([programme("ffmpeg"), "-hide_banner", "-nostats", "-i", fichier, "-an",
    "-vf", `select='gt(scene,${seuil})',showinfo`, "-f", "null", "-"]);
  if (r.exitCode !== 0) throw new Error(`ffmpeg a échoué : ${r.stderr.toString().slice(-300)}`);
  return lireCoupes(r.stderr.toString());
}

// Une image clé JPEG par plan, au milieu du plan.
export function extraireImagesCles(fichier: string, plans: Plan[], dossierImages: string): PlanImage[] {
  mkdirSync(dossierImages, { recursive: true });
  return plans.map((p, i) => {
    const image = join(dossierImages, `plan-${i + 1}.jpg`);
    const milieu = (p.debut + p.fin) / 2;
    const r = Bun.spawnSync([programme("ffmpeg"), "-y", "-v", "error", "-ss", String(milieu), "-i", fichier,
      "-frames:v", "1", "-vf", "scale=-2:'min(540,ih)'", "-q:v", "3", image]);
    if (r.exitCode !== 0) throw new Error(`image clé ${i + 1} impossible : ${r.stderr.toString().slice(-200)}`);
    return { ...p, image };
  });
}

export async function detecterPlans(fichier: string, dossierImages: string,
  opts: { seuil?: number; dureeMin?: number } = {}): Promise<PlanImage[]> {
  const duree = dureeVideo(fichier);
  const plans = fusionnerPlansCourts(plansDepuisCoupes(coupesFfmpeg(fichier, opts.seuil), duree), opts.dureeMin);
  return extraireImagesCles(fichier, plans, dossierImages);
}
