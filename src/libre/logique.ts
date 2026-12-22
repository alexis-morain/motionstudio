// Logique du kit des scènes libres, sans React : ajustement du texte, frappe, trajet du curseur, compteur.
// Chaque fonction est pure (le temps entre en argument) : testable, et identique au rendu et dans l'aperçu.
import { decouperMots } from "../film/typographie";

// Chasse moyenne prudente d'un caractère en gras, en em (la même que tailleTitre des gabarits).
export const CHASSE = 0.6;

// Coupe un texte en lignes, mot à mot, pour une largeur et une taille de police données.
export function couper(texte: string, largeur: number, taille: number, chasse = CHASSE): string[] {
  const parLigne = Math.max(1, Math.floor(largeur / (taille * chasse)));
  const lignes: string[] = [];
  let ligne = "";
  for (const mot of decouperMots(texte)) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (essai.length <= parLigne || !ligne) ligne = essai;
    else { lignes.push(ligne); ligne = mot; }
  }
  if (ligne) lignes.push(ligne);
  return lignes;
}

export type Boite = { largeur: number; hauteur: number; max: number; min?: number; interligne?: number; chasse?: number; lignesMax?: number };

// Plus grande taille de police (entière, entre min et max) pour que le texte tienne dans la boîte :
// chaque mot dans la largeur, les lignes dans la hauteur et dans `lignesMax`.
export function tailleAjustee(texte: string, b: Boite): number {
  const min = b.min ?? 18;
  const interligne = b.interligne ?? 1.1;
  const chasse = b.chasse ?? CHASSE;
  const motMax = Math.max(1, ...decouperMots(texte).map((m) => m.length));
  for (let t = Math.floor(b.max); t > min; t--) {
    if (motMax * t * chasse > b.largeur) continue;
    const n = couper(texte, b.largeur, t, chasse).length;
    if (n * t * interligne <= b.hauteur && (!b.lignesMax || n <= b.lignesMax)) return t;
  }
  return min;
}

// Texte tapé au clavier à l'instant t : `cps` caractères par seconde à partir de `debut`.
export function texteFrappe(texte: string, t: number, debut: number, cps = 18): string {
  const n = Math.floor(Math.max(0, t - debut) * cps + 1e-9);
  return [...texte].slice(0, n).join("");
}

// Fin de la frappe (s) : utile pour enchaîner une action après.
export const finFrappe = (texte: string, debut: number, cps = 18) => debut + [...texte].length / cps;

export type Etape = { x: number; y: number; t: number; clic?: boolean };
export type PositionCurseur = { x: number; y: number; presse: number; onde: number };

const douce = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const PRESSION = 0.25;
const ONDE = 0.55;

// Position du curseur à l'instant t sur un trajet d'étapes datées ; `presse` (0 → 1 → 0) juste après un clic,
// `onde` (0 → 1) pour le cercle qui s'élargit autour du clic.
export function positionCurseur(trajet: Etape[], t: number): PositionCurseur {
  const etapes = [...trajet].sort((a, b) => a.t - b.t);
  if (!etapes.length) return { x: 0, y: 0, presse: 0, onde: 0 };
  let x = etapes[0].x;
  let y = etapes[0].y;
  if (t >= etapes.at(-1)!.t) ({ x, y } = etapes.at(-1)!);
  else {
    for (let i = 0; i < etapes.length - 1; i++) {
      const a = etapes[i];
      const b = etapes[i + 1];
      if (t >= a.t && t < b.t) {
        const p = douce((t - a.t) / Math.max(1e-6, b.t - a.t));
        x = a.x + (b.x - a.x) * p;
        y = a.y + (b.y - a.y) * p;
        break;
      }
    }
  }
  let presse = 0;
  let onde = 0;
  for (const e of etapes) {
    if (!e.clic) continue;
    const dt = t - e.t;
    if (dt >= 0 && dt <= PRESSION) presse = Math.max(presse, Math.sin((Math.PI * dt) / PRESSION));
    if (dt >= 0 && dt <= ONDE) onde = Math.max(onde, dt / ONDE);
  }
  return { x, y, presse, onde };
}

// Instants des clics d'un trajet : les repères de bruitage « clic » (lot 2.5).
export const clicsDuTrajet = (trajet: Etape[]) => trajet.filter((e) => e.clic).map((e) => e.t).sort((a, b) => a - b);

const NOMBRE = /\d+(?:[   .]\d{3})*(?:,\d+)?/;

// Valeur affichée par un compteur à la progression p (0 → 1) : le premier nombre du texte compte depuis zéro,
// préfixe, suffixe, décimales et séparateur de milliers gardés. Un texte sans nombre reste tel quel.
export function valeurCompteur(cible: string, p: number): string {
  const m = cible.match(NOMBRE);
  if (!m || m.index === undefined) return cible;
  const brut = m[0];
  const separateur = brut.match(/\d([   .])\d{3}/)?.[1] ?? null;
  const decimales = brut.includes(",") ? brut.split(",")[1].length : 0;
  const valeur = Number(brut.replace(/[   .]/g, "").replace(",", "."));
  const courant = valeur * Math.min(1, Math.max(0, p));
  let [entier, dec] = courant.toFixed(decimales).split(".");
  if (separateur) entier = entier.replace(/\B(?=(\d{3})+(?!\d))/g, separateur);
  const nombre = dec ? `${entier},${dec}` : entier;
  return cible.slice(0, m.index) + nombre + cible.slice(m.index + brut.length);
}
