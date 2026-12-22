// Charte du film prête à l'emploi : couleurs, rayons et ombres que les gabarits et le kit des scènes libres lisent.
// Sans charte enrichie (anciens films, projets sans site), chaque valeur est celle que les gabarits codaient en dur
// avant le lot 0.3 : un ancien film rend à l'identique.
import type { DA } from "./schema";

export type Charte = {
  surface: string; barre: string; pastilles: string; anneau: string;
  texteSecondaire: string; opaciteSecondaire: number;
  rayonCarte: number; rayonFenetre: number; rayonBouton: number;
  ombreCarte: string; ombreFenetre: string; ombreEtiquette: string;
  palette: string[];
};

type Entree = Pick<DA, "fond" | "texte" | "accent"> & Partial<Pick<DA, "surface" | "bordure" | "texteSecondaire" | "rayon" | "ombre" | "palette">>;

// Les rayons sont relevés sur le site affiché en 1440 px ; le film en fait 1920.
const ECHELLE = 1920 / 1440;

const OMBRES = {
  marquee: { carte: "0 30px 70px -24px rgba(0,0,0,0.35)", fenetre: "0 40px 90px -30px rgba(0,0,0,0.3)", etiquette: "0 18px 40px -16px rgba(0,0,0,0.35)" },
  douce: { carte: "0 14px 34px -14px rgba(0,0,0,0.18)", fenetre: "0 20px 48px -18px rgba(0,0,0,0.16)", etiquette: "0 8px 20px -10px rgba(0,0,0,0.22)" },
  aucune: { carte: "none", fenetre: "none", etiquette: "none" },
};

const canaux = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// Mélange de deux couleurs #rrggbb : part `t` de b dans a.
export function melange(a: string, b: string, t: number): string {
  const [x, y] = [canaux(a), canaux(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

// Plusieurs ombres CSS en une, sans les « none » (une liste qui en contient un est invalide).
export const ombres = (...l: string[]) => l.filter((x) => x && x !== "none").join(", ") || "none";

export function charte(da: Entree): Charte {
  const carte = da.rayon?.carte;
  const bouton = da.rayon?.bouton;
  const ombres = OMBRES[da.ombre ?? "marquee"];
  // Palette de série complétée à 6 par des nuances de l'accent et du texte.
  const palette = [...(da.palette ?? [da.accent, da.texte])];
  for (const c of [da.accent, da.texte, melange(da.accent, da.fond, 0.5), melange(da.accent, da.texte, 0.5), melange(da.texte, da.fond, 0.5), melange(da.accent, da.fond, 0.75)]) {
    if (palette.length >= 6) break;
    if (!palette.includes(c)) palette.push(c);
  }
  while (palette.length < 6) palette.push(melange(palette.at(-1)!, da.fond, 0.4));
  return {
    surface: da.surface ?? "#ffffff",
    barre: da.surface ? melange(da.surface, da.texte, 0.06) : "#f1f1f3",
    pastilles: da.surface ? melange(da.surface, da.texte, 0.18) : "#d3d3d8",
    anneau: `0 0 0 1px ${da.bordure ?? "rgba(0,0,0,0.08)"}`,
    texteSecondaire: da.texteSecondaire ?? da.texte,
    opaciteSecondaire: da.texteSecondaire ? 1 : 0.8,
    rayonCarte: carte === undefined ? 14 : Math.min(48, Math.round(carte * ECHELLE)),
    rayonFenetre: carte === undefined ? 18 : Math.min(48, Math.round(carte * ECHELLE)),
    rayonBouton: bouton === undefined || bouton >= 999 ? 999 : Math.round(bouton * ECHELLE),
    ombreCarte: ombres.carte, ombreFenetre: ombres.fenetre, ombreEtiquette: ombres.etiquette,
    palette,
  };
}
