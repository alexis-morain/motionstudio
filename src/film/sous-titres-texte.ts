// Découpe des mots d'une voix en cartons de sous-titres (deux lignes au plus) et export SRT / VTT. Fonctions pures.
export type MotTemps = { texte: string; debut: number; fin: number };
export type Carton = { debut: number; fin: number; mots: MotTemps[] };
export type OptionsDecoupe = { caracteresMax: number; dureeMin?: number };

export const CARACTERES_PAYSAGE = 32;
export const CARACTERES_VERTICAL = 24;
const LIGNES_MAX = 2;

// Mots qui appellent le suivant (articles, prépositions, conjonctions, « bien », « très ») : ni un carton ni une ligne
// ne finissent sur eux quand on peut l'éviter (premier usage : « pour les entrepreneurs et les / freelances »).
const LIAISON = new Set(["le", "la", "les", "l'", "un", "une", "des", "du", "de", "d'", "au", "aux", "à", "et", "ou", "en", "pour", "par", "sur",
  "sous", "avec", "sans", "dans", "chez", "vers", "que", "qu'", "qui", "ce", "cet", "cette", "ces", "son", "sa", "ses", "leur", "leurs", "mon", "ma",
  "mes", "ton", "ta", "tes", "notre", "nos", "votre", "vos", "ne", "n'", "se", "s'", "y", "très", "plus", "bien", "tout", "tous", "toutes",
  "the", "a", "an", "of", "to", "and", "for", "with", "in", "on", "your", "our"]);
export const motDeLiaison = (t: string) => LIAISON.has(t.toLowerCase().replace(/[’]/g, "'"));
const ponctue = (t: string) => /[.!?…,;:–—]["»”)]*$/.test(t);

// Répartit des mots en lignes de `max` caractères au plus (un mot trop long garde sa ligne). Renvoie les indices de mots par ligne.
// Deux lignes possibles : la coupe est choisie, pas remplie au plus près ; lignes équilibrées, de préférence après une
// ponctuation, jamais après un mot de liaison si une autre coupe tient.
export function repartirLignes(textes: string[], max: number): number[][] {
  const longueur = (a: number, b: number) => textes.slice(a, b).join(" ").length;
  const n = textes.length;
  if (n > 1 && longueur(0, n) > max) {
    let meilleure = -1;
    let score = Infinity;
    for (let k = 1; k < n; k++) {
      const l1 = longueur(0, k), l2 = longueur(k, n);
      if (l1 > max || l2 > max) continue;
      const s = Math.abs(l1 - l2) + (motDeLiaison(textes[k - 1]) ? 1000 : 0) - (ponctue(textes[k - 1]) ? 12 : 0);
      if (s < score) { score = s; meilleure = k; }
    }
    if (meilleure > 0) return [Array.from({ length: meilleure }, (_, i) => i), Array.from({ length: n - meilleure }, (_, i) => meilleure + i)];
  }
  const lignes: number[][] = [];
  let lg = 0;
  textes.forEach((t, i) => {
    const l = lignes[lignes.length - 1];
    if (l && lg + 1 + t.length <= max) { l.push(i); lg += 1 + t.length; }
    else { lignes.push([i]); lg = t.length; }
  });
  return lignes;
}

const tient = (textes: string[], max: number) => repartirLignes(textes, max).length <= LIGNES_MAX;
const finPhrase = (t: string) => /[.!?…]["»”)]*$/.test(t);
const finVirgule = (t: string) => /[,;:–—]["»”)]*$/.test(t);

// Coupe les mots en cartons : on remplit jusqu'à la limite, on coupe de préférence après une ponctuation
// (toujours après un point, après une virgule dès que le carton est à moitié plein), jamais sous `dureeMin` si on peut l'éviter.
export function lignesDeSousTitres(mots: MotTemps[], { caracteresMax, dureeMin = 0.8 }: OptionsDecoupe): Carton[] {
  const groupes: MotTemps[][] = [];
  let cour: MotTemps[] = [];
  const duree = (g: MotTemps[]) => g[g.length - 1].fin - g[0].debut;
  const pousser = () => { if (cour.length) groupes.push(cour); cour = []; };
  for (const m of mots) {
    if (cour.length && !tient([...cour, m].map((x) => x.texte), caracteresMax)) {
      // Plein : reculer jusqu'à la dernière ponctuation du carton, si elle laisse assez de matière.
      let coupe = -1;
      for (let i = cour.length - 2; i >= 0; i--) if (finPhrase(cour[i].texte) || finVirgule(cour[i].texte)) { coupe = i + 1; break; }
      // Sinon, la dernière coupe qui ne laisse pas un mot de liaison en fin de carton.
      if (coupe <= 0 || coupe < cour.length / 2) {
        coupe = -1;
        for (let k = cour.length; k >= Math.ceil(cour.length / 2); k--) if (!motDeLiaison(cour[k - 1].texte)) { coupe = k; break; }
      }
      if (coupe > 0 && coupe < cour.length) { const reste = cour.slice(coupe); cour = cour.slice(0, coupe); pousser(); cour = reste; }
      else pousser();
    }
    cour.push(m);
    const long = cour.map((x) => x.texte).join(" ").length;
    if (duree(cour) >= dureeMin && (finPhrase(m.texte) || (finVirgule(m.texte) && long >= caracteresMax * 0.6))) pousser();
  }
  pousser();
  return fusionnerCourts(groupes, caracteresMax, dureeMin).map((g, i, tous) => {
    // Un carton court reste affiché jusqu'à dureeMin, sans mordre sur le suivant.
    const suivant = tous[i + 1]?.[0].debut ?? Infinity;
    const fin = Math.min(Math.max(g[g.length - 1].fin, g[0].debut + dureeMin), suivant);
    return { debut: g[0].debut, fin: Math.max(fin, g[g.length - 1].fin), mots: g };
  });
}

// Un carton plus court que dureeMin se joint au voisin si le tout tient encore sur deux lignes.
function fusionnerCourts(groupes: MotTemps[][], max: number, dureeMin: number): MotTemps[][] {
  const res: MotTemps[][] = [];
  for (const g of groupes) {
    const prec = res[res.length - 1];
    const court = (x: MotTemps[]) => x[x.length - 1].fin - x[0].debut < dureeMin;
    if (prec && (court(g) || court(prec)) && tient([...prec, ...g].map((x) => x.texte), max)) res[res.length - 1] = [...prec, ...g];
    else res.push(g);
  }
  return res;
}

// Décale tous les temps (la voix d'une scène part 0,25 s après le début de la scène).
export const decalerCartons = (cartons: Carton[], secondes: number): Carton[] =>
  cartons.map((c) => ({ debut: c.debut + secondes, fin: c.fin + secondes, mots: c.mots.map((m) => ({ ...m, debut: m.debut + secondes, fin: m.fin + secondes })) }));

function horodatage(s: number, virgule: boolean): string {
  const ms = Math.round(Math.max(0, s) * 1000);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${virgule ? "," : "."}${p(ms % 1000, 3)}`;
}

function texteCarton(c: Carton, max: number): string {
  const textes = c.mots.map((m) => m.texte);
  return repartirLignes(textes, max).map((l) => l.map((i) => textes[i]).join(" ")).join("\n");
}

export function versSrt(cartons: Carton[], caracteresMax = CARACTERES_PAYSAGE): string {
  return cartons.map((c, i) => `${i + 1}\n${horodatage(c.debut, true)} --> ${horodatage(c.fin, true)}\n${texteCarton(c, caracteresMax)}\n`).join("\n");
}

export function versVtt(cartons: Carton[], caracteresMax = CARACTERES_PAYSAGE): string {
  return `WEBVTT\n\n${cartons.map((c) => `${horodatage(c.debut, false)} --> ${horodatage(c.fin, false)}\n${texteCarton(c, caracteresMax)}\n`).join("\n")}`;
}

// Couleurs des sous-titres : une pastille foncée ou claire (la plus sombre de fond/texte du film, ou l'inverse)
// sur laquelle le texte et le mot surligné (accent) restent lisibles.
import { contraste } from "../etude/couleurs";
import { melange } from "./charte";
export function couleursSousTitres(da: { fond: string; texte: string; accent: string }) {
  // La pastille prend la couleur du texte du film : elle se détache toujours de son fond. Le texte prend la couleur
  // du fond (ou blanc, noir) ; l'accent est éclairci ou foncé vers le texte jusqu'à rester lisible sur la pastille.
  const pastille = da.texte;
  const texte = [da.fond, "#ffffff", "#111111"].sort((a, b) => contraste(b, pastille) - contraste(a, pastille))[0];
  let accent = da.accent;
  for (let t = 0.15; contraste(accent, pastille) < 3 && t <= 1; t += 0.15) accent = melange(da.accent, texte, t);
  if (contraste(accent, pastille) < 3) accent = texte;
  return { pastille, texte, accent };
}

// Taille, longueur de ligne et distance au bord bas selon la forme du cadre. Le bas appartient
// à l'interface des réseaux : 27 % en vertical (la légende de TikTok, zones-reseaux.ts), 20 % en portrait et en carré.
export function parametresSousTitres(forme: "paysage" | "portrait" | "carre" | "vertical", hauteur: number) {
  if (forme === "paysage") return { caracteresMax: CARACTERES_PAYSAGE, taille: 52, bas: 90 };
  return { caracteresMax: CARACTERES_VERTICAL, taille: forme === "carre" ? 44 : 48, bas: Math.round(hauteur * (forme === "vertical" ? 0.27 : 0.2)) + (forme === "vertical" ? 12 : 30) };
}

// Un film a des sous-titres à montrer : des mots datés sur une voix off ou sur une prise face caméra.
type SceneMots = { type: string; voix?: { mots?: unknown[] }; mots?: unknown[] };
export const aDesSousTitres = (f: { scenes: SceneMots[] }) =>
  f.scenes.some((s) => !!s.voix?.mots?.length || (s.type === "facecam" && !!s.mots?.length));
