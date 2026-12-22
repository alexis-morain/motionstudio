// Repères de bruitage d'un film (lot 2.5) : fonction pure, sans React ni ffmpeg.
// Les temps des apparitions reprennent ceux de src/scenes/scenes.tsx : si une scène change son rythme, ce fichier suit.
import { tempsDesPoints } from "../storyboard/controles";
import { reperesTransitions } from "./raccord";
import { FPS, TRANSITION_IMAGES, type Film } from "./schema";

export type NatureSfx = "whoosh" | "impact" | "clic" | "pop" | "montee";
export type ReglageSfx = "auto" | "aucun" | { t: number; nature: NatureSfx }[];
export type RepereSfx = { image: number; nature: NatureSfx; volume: number };

export type OptionsSfx = {
  // Clics d'une scène libre : t en secondes depuis le début de la scène (clicsDuTrajet du kit).
  clics?: { scene: number; t: number }[];
  // Durée de chaque son (catalogue) : sert à centrer le whoosh et à terminer la montée sur la scène fin.
  durees?: Partial<Record<NatureSfx, number>>;
  // Écart minimal entre deux sons, en secondes.
  ecartMin?: number;
};

const DUREES: Record<NatureSfx, number> = { whoosh: 0.7, impact: 0.9, clic: 0.1, pop: 0.2, montee: 1.6 };
const VOLUMES: Record<NatureSfx, number> = { whoosh: 0.5, impact: 0.7, clic: 0.4, pop: 0.35, montee: 0.35 };
const VOLUME_RIDEAU = 0.75;
// À égalité d'instant, le son le plus marquant reste.
const PRIORITE: Record<NatureSfx, number> = { impact: 5, montee: 4, whoosh: 3, clic: 2, pop: 1 };

// Instants (s depuis le début de la scène) des sons propres à une scène en réglage « auto ».
function sonsAuto(sc: Film["scenes"][number]): { t: number; nature: NatureSfx }[] {
  const pops = (ts: number[]) => ts.map((t) => ({ t, nature: "pop" as const }));
  switch (sc.type) {
    case "site": return pops(sc.etiquettes.map((_, i) => 1.1 + i * 0.75));
    case "mobile": return pops(sc.etiquettes.map((_, i) => 1.0 + i * 0.7));
    case "sections": return pops(sc.cartes.map((_, i) => 0.3 + i * 0.35 + 0.45));
    case "points": return pops(tempsDesPoints(sc.points));
    case "chiffre": return [{ t: 0.15 + 1.1, nature: "impact" }];
    default: return [];
  }
}

const reglageDe = (sc: Film["scenes"][number]): ReglageSfx => ((sc as { sfx?: ReglageSfx }).sfx ?? "auto");

export function reperesBruitages(f: Pick<Film, "scenes">, fps = FPS, options: OptionsSfx = {}): RepereSfx[] {
  const duree = { ...DUREES, ...options.durees };
  const ecart = Math.round((options.ecartMin ?? 0.25) * fps);
  // Image de début de chaque scène (les transitions se chevauchent).
  const debuts: number[] = [];
  let d = 0;
  for (const sc of f.scenes) { debuts.push(d); d += Math.round(sc.duree * fps) - TRANSITION_IMAGES; }

  const reperes: RepereSfx[] = [];
  const ajouter = (image: number, nature: NatureSfx, volume = VOLUMES[nature]) => reperes.push({ image: Math.max(0, Math.round(image)), nature, volume });
  const apres = (scene: number, t: number) => debuts[scene] + t * fps;

  // Whoosh : son centré sur la coupe, « rideau » plus appuyé. « aucun » sur la scène d'arrivée le coupe.
  const coupes = reperesTransitions(f, fps);
  coupes.forEach((c, k) => {
    if (reglageDe(f.scenes[k + 1]) === "aucun") return;
    ajouter(c.image - (duree.whoosh * fps) / 2, "whoosh", c.transition === "rideau" ? VOLUME_RIDEAU : VOLUMES.whoosh);
  });

  f.scenes.forEach((sc, i) => {
    const reglage = reglageDe(sc);
    if (reglage === "aucun") return;
    const propres = reglage === "auto" ? sonsAuto(sc) : reglage;
    for (const s of propres) ajouter(apres(i, s.t), s.nature);
    if (reglage === "auto" && sc.type === "fin" && i > 0) ajouter(debuts[i] - duree.montee * fps, "montee");
  });

  if (options.clics) {
    for (const c of options.clics) {
      const sc = f.scenes[c.scene];
      if (sc && reglageDe(sc) !== "aucun") ajouter(apres(c.scene, c.t), "clic");
    }
  }

  return espacer(reperes, ecart);
}

// Retire les sons trop proches d'un autre : le plus prioritaire reste, puis le plus tôt.
function espacer(reperes: RepereSfx[], ecart: number): RepereSfx[] {
  const parPriorite = [...reperes].sort((a, b) => PRIORITE[b.nature] - PRIORITE[a.nature] || a.image - b.image);
  const gardes: RepereSfx[] = [];
  for (const r of parPriorite) if (gardes.every((g) => Math.abs(g.image - r.image) >= ecart)) gardes.push(r);
  return gardes.sort((a, b) => a.image - b.image);
}

// Fichier du catalogue de chaque repère (lot W1) : les variantes d'une même nature tournent (whoosh 1, 2, 3, 1…).
// Pur, sans chemin de disque : sert le rendu web (pistes dans la composition) et le mixage ffmpeg (src/rendu/sfx.ts).
export function pistesBruitages(reperes: RepereSfx[], catalogue: Record<string, { fichier: string; nature: string }>): { fichier: string; image: number; volume: number }[] {
  const compteur: Record<string, number> = {};
  return reperes.map((r) => {
    const variantes = Object.values(catalogue).filter((b) => b.nature === r.nature);
    if (!variantes.length) throw new Error(`aucun bruitage de nature « ${r.nature} » dans le catalogue`);
    const k = compteur[r.nature] ?? 0;
    compteur[r.nature] = k + 1;
    return { fichier: variantes[k % variantes.length].fichier, image: r.image, volume: r.volume };
  });
}
