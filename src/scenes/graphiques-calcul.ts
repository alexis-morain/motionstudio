// Calculs des scènes graphique et étapes, sans React : formats, échelles, parts. Partagés avec les contrôles.

// Valeur au format français (espace des milliers, virgule décimale) suivie de son unité : « 1 200 € », « 98 % », « 4,5/5 ».
export function formaterValeur(v: number, unite = ""): string {
  const decimales = Number.isInteger(v) ? 0 : Math.min(2, String(v).split(".")[1]?.length ?? 0);
  const [entier, dec] = Math.abs(v).toFixed(decimales).split(".");
  const nombre = `${v < 0 ? "−" : ""}${entier.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${dec ? `,${dec}` : ""}`;
  if (!unite) return nombre;
  return /^[%€$£]|^[a-zA-Zà-ÿ]/.test(unite) ? `${nombre} ${unite}` : `${nombre}${unite}`;
}

// Axe des barres et de la courbe : de zéro (ou du minimum s'il est négatif) à la plus grande valeur.
export function echelleGraphique(valeurs: number[]): { min: number; max: number } {
  const min = Math.min(0, ...valeurs);
  const max = Math.max(...valeurs);
  return { min, max: max > min ? max : min + 1 };
}

// Parts d'un anneau : chaque valeur rapportée au total, avec son début (0 → 1 = un tour).
export function partsAnneau(valeurs: number[]): { debut: number; part: number }[] {
  const total = valeurs.reduce((s, v) => s + v, 0) || 1;
  let debut = 0;
  return valeurs.map((v) => { const part = v / total; const r = { debut, part }; debut += part; return r; });
}

// Taille des étiquettes sous les barres ou les points : une seule taille pour toutes, la plus grande (jusqu'à `voulue`)
// où le mot le plus long tient dans la colonne sans être coupé en son milieu ; 20 px au moins (le lint signale le reste).
export const LARGEUR_CARACTERE = 0.62; // largeur moyenne d'un caractère en em, prudente (majuscules, accents)
export function tailleEtiquettes(etiquettes: string[], colonne: number, voulue: number, plancher = 20): number {
  const plusLong = Math.max(1, ...etiquettes.flatMap((e) => e.split(/[\s\-‐–—/]+/)).map((m) => m.length));
  return Math.max(plancher, Math.min(voulue, Math.floor(colonne / (plusLong * LARGEUR_CARACTERE))));
}

// Barres en colonnes tant que leurs étiquettes y tiennent à une taille lisible (`lisible`, 28 px en vertical) sans mot
// coupé ; sinon barres en lignes, étiquette à gauche et barre à droite, où l'étiquette a toute la place voulue.
export function orientationBarres(etiquettes: string[], colonne: number, voulue: number, lisible: number): "colonnes" | "lignes" {
  return tailleEtiquettes(etiquettes, colonne, voulue, 0) >= lisible ? "colonnes" : "lignes";
}

const mots = (texte: string) => texte.split(/\s+/).filter(Boolean);

// Nombre de lignes d'un texte passé à la ligne entre les mots, avec la largeur prudente d'un caractère.
export function nombreDeLignes(texte: string, largeur: number, taille: number): number {
  const parLigne = Math.max(1, Math.floor(largeur / (taille * LARGEUR_CARACTERE)));
  let lignes = 1;
  let courante = 0;
  for (const m of mots(texte)) {
    const l = courante ? courante + 1 + m.length : m.length;
    if (courante && l > parLigne) { lignes++; courante = m.length; } else courante = l;
  }
  return lignes;
}

export type LignesBarres = { taille: number; lignes: number; hauteurLigne: number; epaisseur: number; colonneEtiquette: number; ecart: number; barreMax: number; largeurValeur: number };

// Mise en page des barres en lignes : une ligne par valeur (au plus 200 px), étiquette dans une colonne de 42 à 55 % de
// la zone, à la plus grande taille (de `voulue` à `plancher`) où chaque mot tient et où ses lignes tiennent dans la ligne.
export function lignesBarres(etiquettes: string[], valeurs: string[], z: { l: number; h: number }, o: { voulue: number; plancher: number; tailleValeur: number }): LignesBarres {
  const n = Math.max(1, etiquettes.length);
  const hauteurLigne = Math.min(200, Math.floor(z.h / n));
  const ecart = 28;
  // Mots entiers, traits d'union compris : la scène ne passe pas à la ligne après « No- ».
  const plusLongMot = Math.max(1, ...etiquettes.flatMap(mots).map((m) => m.length));
  // 42 % de la zone, élargis jusqu'à 55 % pour que le mot le plus long tienne à la taille plancher.
  const colonneEtiquette = Math.round(Math.min(z.l * 0.55, Math.max(z.l * 0.42, plusLongMot * LARGEUR_CARACTERE * o.plancher)));
  let taille = o.plancher;
  let lignes = Math.max(...etiquettes.map((e) => nombreDeLignes(e, colonneEtiquette, o.plancher)));
  for (let t = o.voulue; t >= o.plancher; t--) {
    const l = Math.max(...etiquettes.map((e) => nombreDeLignes(e, colonneEtiquette, t)));
    if (plusLongMot * LARGEUR_CARACTERE * t <= colonneEtiquette && l * t * 1.15 <= hauteurLigne) { taille = t; lignes = l; break; }
  }
  const largeurValeur = Math.ceil(Math.max(...valeurs.map((v) => v.length)) * LARGEUR_CARACTERE * o.tailleValeur) + 24;
  const barreMax = z.l - colonneEtiquette - ecart - largeurValeur;
  return { taille, lignes, hauteurLigne, epaisseur: Math.round(Math.min(64, hauteurLigne * 0.45)), colonneEtiquette, ecart, barreMax, largeurValeur };
}
