// Palette d'un site à partir des couleurs calculées relevées par Playwright.

export function versHex(css: string): string | null {
  const m = css.trim().match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  if (m[4] !== undefined) {
    const a = m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    if (a < 0.9) return null;
  }
  return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
}

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// Saturation HSL, nulle pour les tons trop sombres ou trop pâles : un brun presque noir n'est pas un accent.
function saturation(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (l < 0.18 || l > 0.9 || max === min) return 0;
  return (max - min) / (1 - Math.abs(2 * l - 1));
}

function plusFrequente(couleurs: string[]): string | null {
  const compte = new Map<string, number>();
  for (const c of couleurs) compte.set(c, (compte.get(c) ?? 0) + 1);
  let meilleure: string | null = null;
  let n = 0;
  for (const [c, k] of compte) if (k > n) [meilleure, n] = [c, k];
  return meilleure;
}

export type Observations = { fonds: string[]; titres: string[]; accents: string[] };
export type Palette = { fond: string; texte: string; accent: string };

export function choisirPalette(obs: Observations): Palette {
  const hex = (l: string[]) => l.map(versHex).filter((c): c is string => c !== null);
  const fond = plusFrequente(hex(obs.fonds)) ?? "#ffffff";

  let texte = plusFrequente(hex(obs.titres)) ?? "#111111";
  if (contraste(texte, fond) < 4.5) texte = contraste("#111111", fond) >= contraste("#ffffff", fond) ? "#111111" : "#ffffff";

  // Accent : la couleur saturée la plus fréquente parmi boutons et liens, visible sur le fond.
  const candidats = hex(obs.accents).filter((c) => saturation(c) >= 0.35 && contraste(c, fond) >= 1.8);
  const accent = plusFrequente(candidats) ?? texte;

  return { fond, texte, accent };
}

// --- Charte enrichie (lot 0.3) ---

// Une ombre CSS calculée (« rgba(0, 0, 0, 0.1) 0px 1px 3px 0px, … ») ramenée à trois niveaux : on ne recopie
// jamais une chaîne CSS du site dans le film, on en garde le caractère.
export function classerOmbre(css: string): "aucune" | "douce" | "marquee" {
  if (!css || css === "none") return "aucune";
  let force = 0;
  for (const o of css.split(/,(?![^(]*\))/)) {
    if (/\binset\b/.test(o)) continue;
    const a = o.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/);
    const alpha = a ? Number(a[1]) : /rgb\(/.test(o) ? 1 : 0;
    const l = [...o.replace(/rgba?\([^)]*\)/, "").matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1]));
    force = Math.max(force, alpha * (Math.abs(l[1] ?? 0) + (l[2] ?? 0)));
  }
  return force === 0 ? "aucune" : force < 4 ? "douce" : "marquee";
}

export type ObservationsCharte = {
  cartes: { fond: string; bordure: string | null; rayon: number; ombre: string; aire: number }[];
  boutons: { rayon: number; hauteur: number }[];
  secondaires: { couleur: string; poids: number }[];
  couleurs: { couleur: string; poids: number }[];
};
export type CharteEtude = {
  surface?: string; bordure?: string; texteSecondaire?: string;
  rayon?: { bouton?: number; carte?: number }; ombre?: "aucune" | "douce" | "marquee"; palette?: string[];
};

function plusLourde<T>(l: { v: T | null; poids: number }[]): T | undefined {
  const total = new Map<T, number>();
  for (const { v, poids } of l) if (v !== null) total.set(v, (total.get(v) ?? 0) + poids);
  let meilleure: T | undefined;
  let max = 0;
  for (const [v, p] of total) if (p > max) [meilleure, max] = [v, p];
  return meilleure;
}

const mediane = (l: number[]) => {
  const t = [...l].sort((a, b) => a - b);
  return t.length ? t[Math.floor((t.length - 1) / 2)] : undefined;
};

const distance = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const DISTINCTES = 48;

export function choisirCharte(obs: ObservationsCharte, p: Palette): CharteEtude {
  const c: CharteEtude = {};
  const surface = plusLourde(obs.cartes.map((k) => ({ v: versHex(k.fond), poids: k.aire })));
  if (surface) c.surface = surface;
  const bordure = plusLourde(obs.cartes.map((k) => ({ v: k.bordure ? versHex(k.bordure) : null, poids: k.aire })));
  if (bordure) c.bordure = bordure;
  const secondaire = plusLourde(obs.secondaires.map((s) => {
    const h = versHex(s.couleur);
    return { v: h && h !== p.texte && contraste(h, p.fond) >= 3 ? h : null, poids: s.poids };
  }));
  if (secondaire) c.texteSecondaire = secondaire;
  // Un bouton dont le rayon atteint la moitié de sa hauteur est une pilule.
  const bouton = mediane(obs.boutons.map((b) => (b.rayon >= b.hauteur / 2 - 1 ? 999 : b.rayon)));
  const carte = mediane(obs.cartes.map((k) => k.rayon));
  if (bouton !== undefined || carte !== undefined) c.rayon = { ...(bouton !== undefined ? { bouton } : {}), ...(carte !== undefined ? { carte: Math.min(60, carte) } : {}) };
  const ombre = plusLourde(obs.cartes.map((k) => ({ v: classerOmbre(k.ombre), poids: k.aire })));
  if (ombre) c.ombre = ombre;

  // Palette de série : l'accent, puis les couleurs franches par poids, le texte, puis les neutres ; jamais le fond,
  // jamais deux couleurs trop proches.
  const poids = new Map<string, number>();
  for (const x of obs.couleurs) { const h = versHex(x.couleur); if (h) poids.set(h, (poids.get(h) ?? 0) + x.poids); }
  const parPoids = [...poids].sort((a, b) => b[1] - a[1]).map(([h]) => h);
  const palette: string[] = [];
  const ajouter = (h: string) => {
    if (palette.length < 6 && distance(h, p.fond) >= DISTINCTES && palette.every((x) => distance(x, h) >= DISTINCTES)) palette.push(h);
  };
  ajouter(p.accent);
  parPoids.filter((h) => saturation(h) >= 0.35).forEach(ajouter);
  ajouter(p.texte);
  parPoids.filter((h) => saturation(h) < 0.35).forEach(ajouter);
  if (palette.length) c.palette = palette;
  return c;
}

// Un logo qui se confond avec le fond (blanc sur clair) est posé sur une pastille de la couleur du texte,
// ou de l'accent si le texte ne le fait pas ressortir. null : le logo se lit tel quel.
export function fondDuLogo(couleurLogo: string | null, p: Palette): string | null {
  if (!couleurLogo || contraste(couleurLogo, p.fond) >= 1.8) return null;
  for (const c of [p.texte, p.accent]) if (contraste(couleurLogo, c) >= 1.8) return c;
  return null;
}
