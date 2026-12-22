// Plans d'une vidéo de référence : types et calcul pur (coupes → plans), partagés par le moteur (ffmpeg, coupes.ts) et le
// studio web (échantillonnage de la vidéo dans la page, src/web/plans-web.ts). Aucun disque, aucun processus.

export type Plan = { debut: number; fin: number };
export type PlanImage = Plan & { image: string };

export const SEUIL_COUPE = 0.3;
export const DUREE_MIN_PLAN = 0.6;

// Pure : les `pts_time:` de la sortie showinfo, dans l'ordre.
export function lireCoupes(sortieFfmpeg: string): number[] {
  const t: number[] = [];
  for (const m of sortieFfmpeg.matchAll(/pts_time:\s*([0-9]+(?:\.[0-9]+)?)/g)) t.push(Number(m[1]));
  return t;
}

const arrondi = (n: number) => Math.round(n * 1000) / 1000;

// Pure : coupes -> plans contigus sur [0, duree]. Coupes hors cadre ou en double ignorées.
export function plansDepuisCoupes(coupes: number[], duree: number): Plan[] {
  const bornes = [...new Set(coupes.map(arrondi))].filter((c) => c > 0 && c < duree).sort((a, b) => a - b);
  const points = [0, ...bornes, arrondi(duree)];
  const plans: Plan[] = [];
  for (let i = 0; i < points.length - 1; i++) plans.push({ debut: points[i], fin: points[i + 1] });
  return plans;
}

// Pure : un plan plus court que `min` est absorbé par son voisin (le précédent, ou le suivant pour le premier).
export function fusionnerPlansCourts(plans: Plan[], min = DUREE_MIN_PLAN): Plan[] {
  const r = plans.map((p) => ({ ...p }));
  let i = 0;
  while (r.length > 1 && i < r.length) {
    if (r[i].fin - r[i].debut >= min) { i++; continue; }
    if (i > 0) { r[i - 1].fin = r[i].fin; r.splice(i, 1); }
    else { r[1].debut = r[0].debut; r.splice(0, 1); }
  }
  return r;
}
