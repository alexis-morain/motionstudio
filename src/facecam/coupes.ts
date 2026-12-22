// Coupes d'une prise face caméra : silences (sortie de ffmpeg silencedetect), hésitations (« euh », répétitions),
// plan de coupe = segments gardés, et CARTE temps source <-> temps de sortie. Tout est pur, sans fichier ni processus.
import type { Mot } from "../voix/recaler";

export type Intervalle = { debut: number; fin: number };
export type Segment = { source: Intervalle; sortie: number };
// La carte : segments gardés mis bout à bout. `sortie` = début du segment dans le film monté.
export type Carte = { duree: number; dureeSource: number; fondu: number; segments: Segment[] };

export const MARGE = 0.08;
export const FONDU = 0.015;
const MIN_SEGMENT = 0.05;
export const DUREE_MIN_MOT = 0.12; // durée minimale d'un mot recalé, pour qu'un sous-titre le montre
const arrondir = (x: number) => Math.round(x * 1000) / 1000;

// Lit la sortie (stderr) de `ffmpeg -af silencedetect`. Un silence ouvert à la fin de la prise est fermé à `duree`.
export function lireSilences(sortie: string, duree: number): Intervalle[] {
  const res: Intervalle[] = [];
  let ouvert: number | null = null;
  for (const l of sortie.split("\n")) {
    const d = l.match(/silence_start:\s*(-?[\d.]+)/);
    if (d) { ouvert = Math.max(0, Number(d[1])); continue; }
    const f = l.match(/silence_end:\s*(-?[\d.]+)/);
    if (f && ouvert !== null) {
      res.push({ debut: ouvert, fin: Number(f[1]) });
      ouvert = null;
    }
  }
  if (ouvert !== null && duree > ouvert) res.push({ debut: ouvert, fin: duree });
  return res;
}

const norm = (m: string) => m.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TICS = new Set(["euh", "heu", "eh", "hum", "hmm", "mmm", "ben", "bah", "beh", "hem"]);
// « eu » : whisper écrit souvent « Eu, » pour « euh » ; c'est aussi le participe d'avoir (« j'ai eu »).
const AUXILIAIRES_AVOIR = new Set(["ai", "jai", "as", "a", "avons", "avez", "ont", "avais", "avait", "avions", "aviez", "avaient", "aurai", "aurais", "aurait", "auraient", "avoir", "ayant"]);

// Indices des mots à retirer : tics de langage et répétition immédiate d'un mot (on garde la dernière occurrence).
export function hesitations(mots: Mot[]): number[] {
  const res: number[] = [];
  mots.forEach((m, i) => {
    const n = norm(m.texte);
    if (!n) return;
    if (TICS.has(n)) { res.push(i); return; }
    if (n === "eu" && !AUXILIAIRES_AVOIR.has(i > 0 ? norm(mots[i - 1].texte) : "")) { res.push(i); return; }
    const suivant = mots[i + 1] ? norm(mots[i + 1].texte) : "";
    if (suivant === n) res.push(i);
  });
  return res;
}

export type OptionsCoupe = { marge?: number; silenceMin?: number; fondu?: number };

function fusionner(a: Intervalle[]): Intervalle[] {
  const tri = [...a].sort((x, y) => x.debut - y.debut);
  const res: Intervalle[] = [];
  for (const i of tri) {
    const d = res[res.length - 1];
    if (d && i.debut <= d.fin) d.fin = Math.max(d.fin, i.fin);
    else res.push({ ...i });
  }
  return res;
}

// Plan de coupe : ce qui est retiré = silences (rognés de la marge de chaque côté) + hésitations (sans mordre sur la marge des mots gardés).
export function planDeCoupe(mots: Mot[], silences: Intervalle[], duree: number, opt: OptionsCoupe = {}): Carte {
  const marge = opt.marge ?? MARGE;
  const silenceMin = opt.silenceMin ?? 0.5;
  const fondu = opt.fondu ?? FONDU;
  const retires: Intervalle[] = [];
  for (const s of silences) {
    if (s.fin - s.debut < silenceMin) continue;
    // Aux bords de la prise, il n'y a pas de mot à ménager : pas de marge.
    const d = s.debut <= 0.01 ? 0 : s.debut + marge;
    const f = s.fin >= duree - 0.01 ? duree : s.fin - marge;
    if (f - d > 0.02) retires.push({ debut: d, fin: f });
  }
  const aRetirer = new Set(hesitations(mots));
  mots.forEach((m, i) => {
    if (!aRetirer.has(i)) return;
    let prec = i - 1;
    while (prec >= 0 && aRetirer.has(prec)) prec--;
    let suiv = i + 1;
    while (suiv < mots.length && aRetirer.has(suiv)) suiv++;
    const g = Math.max(m.debut, prec >= 0 ? mots[prec].fin + marge : 0);
    const d = Math.min(m.fin, suiv < mots.length ? mots[suiv].debut - marge : duree);
    if (d > g) retires.push({ debut: g, fin: d });
  });
  const coupes = fusionner(retires);
  const gardes: Intervalle[] = [];
  let t = 0;
  for (const c of coupes) {
    if (c.debut - t >= MIN_SEGMENT) gardes.push({ debut: t, fin: c.debut });
    t = Math.max(t, c.fin);
  }
  if (duree - t >= MIN_SEGMENT) gardes.push({ debut: t, fin: duree });
  let sortie = 0;
  const segments = gardes.map((g) => {
    const s: Segment = { source: { debut: arrondir(g.debut), fin: arrondir(g.fin) }, sortie: arrondir(sortie) };
    sortie += g.fin - g.debut;
    return s;
  });
  return { duree: arrondir(sortie), dureeSource: duree, fondu, segments };
}

// Temps source -> temps de sortie. Un instant coupé tombe au début du segment suivant (ou à la fin du film).
export function versSortie(carte: Carte, t: number): number {
  for (const s of carte.segments) {
    if (t < s.source.debut) return s.sortie;
    if (t <= s.source.fin) return arrondir(s.sortie + t - s.source.debut);
  }
  return carte.duree;
}

// Temps de sortie -> temps source (toujours dans un segment gardé).
export function versSource(carte: Carte, t: number): number {
  for (const s of carte.segments) {
    const longueur = s.source.fin - s.source.debut;
    if (t < s.sortie + longueur) return arrondir(s.source.debut + Math.max(0, t - s.sortie));
  }
  const d = carte.segments[carte.segments.length - 1];
  return d ? d.source.fin : 0;
}

export function estGarde(carte: Carte, t: number): boolean {
  return carte.segments.some((s) => t >= s.source.debut && t <= s.source.fin);
}

// Mots recalés sur la carte, qui suivent les coupes. Seules les hésitations disparaissent. Un autre mot dont le milieu tombe dans une coupe est un mot mal daté par
// whisper autour d'un silence (mesuré sur une prise : « Radar. C'est un » posé dans 1,6 s de silence) : il est gardé,
// ramené au bord de la coupe, pour que les sous-titres disent tout ce que la prise dit.
export function recalerSurCarte(mots: Mot[], carte: Carte): Mot[] {
  const res: Mot[] = [];
  const tics = new Set(hesitations(mots));
  for (const [i, m] of mots.entries()) {
    if (tics.has(i)) continue;
    const debut = versSortie(carte, m.debut);
    const fin = Math.max(debut, versSortie(carte, m.fin));
    res.push({ texte: m.texte, debut, fin });
  }
  return etalerMotsCourts(res, carte.duree);
}

// Un mot ramené au bord d'une coupe finit quand il commence : les mots trop courts et leurs deux voisins se partagent
// la fenêtre qui va du début du voisin d'avant à la fin du voisin d'après (bornée au film). Chaque mot y prend au
// moins DUREE_MIN_MOT (moins si la fenêtre est trop étroite pour tous), dans l'ordre, sans chevauchement.
function etalerMotsCourts(mots: Mot[], duree: number): Mot[] {
  const court = mots.map((m) => m.fin - m.debut < DUREE_MIN_MOT - 1e-9);
  const plages: [number, number][] = [];
  for (let i = 0; i < mots.length; i++) {
    if (!court[i]) continue;
    const a = Math.max(0, i - 1);
    let dernierCourt = i;
    while (dernierCourt + 1 < mots.length && court[dernierCourt + 1]) dernierCourt++;
    const b = Math.min(mots.length - 1, dernierCourt + 1);
    const derniere = plages[plages.length - 1];
    if (derniere && a <= derniere[1]) derniere[1] = b; else plages.push([a, b]);
    i = dernierCourt;
  }
  const res = mots.map((m) => ({ ...m }));
  for (let [a, b] of plages) {
    const mesure = () => {
      const debut = Math.max(0, res[a].debut);
      const fin = Math.min(duree, Math.max(res[b].fin, debut));
      const voulues = res.slice(a, b + 1).map((m) => Math.max(m.fin - m.debut, DUREE_MIN_MOT));
      const exces = voulues.map((v) => v - DUREE_MIN_MOT);
      return { debut, fin, voulues, exces, manque: voulues.reduce((x, y) => x + y, 0) - (fin - debut), totalExces: exces.reduce((x, y) => x + y, 0) };
    };
    let g = mesure();
    // Voisins trop justes pour céder la place : la fenêtre s'élargit d'un mot de chaque côté.
    while (g.manque > g.totalExces + 1e-9 && (a > 0 || b < res.length - 1)) {
      a = Math.max(0, a - 1);
      b = Math.min(res.length - 1, b + 1);
      g = mesure();
    }
    const { debut, fin, voulues, exces, manque, totalExces } = g;
    const groupe = res.slice(a, b + 1);
    // Le manque est pris sur ce que les mots longs ont au-delà du minimum ; à défaut, tout est réduit d'autant.
    if (manque > 0) {
      if (totalExces >= manque - 1e-9) voulues.forEach((v, k) => (voulues[k] = Math.max(DUREE_MIN_MOT, v - (manque * exces[k]) / totalExces)));
      else voulues.forEach((v, k) => (voulues[k] = (v * (fin - debut)) / (fin - debut + manque)));
    }
    // Chaque mot garde sa date d'origine quand la place qui reste pour les suivants le permet.
    let t = debut;
    for (let k = 0; k < groupe.length; k++) {
      const reste = voulues.slice(k).reduce((x, y) => x + y, 0);
      const d = Math.max(t, Math.min(groupe[k].debut, fin - reste));
      const f = Math.min(fin, d + voulues[k]);
      res[a + k] = { ...groupe[k], debut: arrondir(d), fin: arrondir(f) };
      t = f;
    }
  }
  return res;
}
