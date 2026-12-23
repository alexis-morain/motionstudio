// Temps forts visuels : un fond de charte (accent plein, thème sombre du site ou encre) pour l'accroche, la fin et
// au plus une scène texte intermédiaire. Logique pure : le choix tient au contraste réel (WCAG), jamais au goût.
// Une scène forte reçoit une DA remplacée (`appliquerTheme`) : ses éléments (barre, surlignage, pastilles, logo, bouton)
// lisent la charte comme d'habitude, sans cas particulier dans les gabarits.
import { contraste } from "../etude/couleurs";
import { melange } from "./charte";
import type { DA, Film, Scene } from "./schema";

export type ThemeFort = { origine: "accent" | "sombre" | "encre"; fond: string; texte: string; accent: string };
type Entree = Pick<DA, "fond" | "texte" | "accent"> & Partial<Pick<DA, "sombre">>;

const TEXTE_MIN = 4.5; // texte courant
const GRAND_MIN = 3; // grands titres, texte secondaire (38 px et plus), accent, surlignage
const ECART_MIN = 2; // le fond fort doit se voir sur le fond du film, sinon ce n'est pas un temps fort
const OPACITE_SECONDAIRE = 0.8; // celle des textes secondaires des gabarits
const SURLIGNAGE = 0.3; // celle du surlignage du mot clé (MotsMontants)

// Un fond, ses textes possibles et ses accents possibles (le premier qui passe tous les contrôles gagne).
function construire(da: Entree, origine: ThemeFort["origine"], fond: string, textes: (string | undefined)[], accents: (string | undefined)[]): ThemeFort | null {
  if (contraste(fond, da.fond) < ECART_MIN) return null;
  for (const texte of [...textes, da.fond, "#ffffff", "#111111"]) {
    if (!texte || contraste(texte, fond) < TEXTE_MIN) continue;
    if (contraste(melange(fond, texte, OPACITE_SECONDAIRE), fond) < GRAND_MIN) continue;
    for (const accent of [...accents, texte]) {
      if (!accent || contraste(accent, fond) < GRAND_MIN) continue;
      if (contraste(texte, melange(fond, accent, SURLIGNAGE)) < GRAND_MIN) continue;
      return { origine, fond, texte, accent };
    }
  }
  return null;
}

// Thèmes possibles, du préféré au moins préféré : accent plein, thème sombre du site, encre (couleur du texte).
export function themesFort(da: Entree): ThemeFort[] {
  const s = da.sombre;
  return [
    construire(da, "accent", da.accent, [], []),
    s?.fond ? construire(da, "sombre", s.fond, [s.texte], [s.accent, da.accent]) : null,
    construire(da, "encre", da.texte, [], [da.accent]),
  ].filter((t): t is ThemeFort => t !== null);
}

// DA d'une scène forte. Le logo garde une pastille : celle du site s'il n'en avait pas (il se lisait sur ce fond),
// la sienne sinon (elle le porte déjà, quel que soit le fond derrière).
export function appliquerTheme(da: DA, t: ThemeFort): DA {
  return {
    ...da, fond: t.fond, texte: t.texte, accent: t.accent, texteSecondaire: undefined,
    logoFond: da.logo ? (da.logoFond ?? da.fond) : da.logoFond,
  };
}

// Scènes qui ont un texte pour seul contenu : les seules à prendre un fond fort.
const TYPES_FORTS = new Set<Scene["type"]>(["ouverture", "accroche", "points", "chiffre", "citation", "fin"]);
export const peutPrendreUnFondFort = (type: Scene["type"]) => TYPES_FORTS.has(type);
// Scène intermédiaire possible, par ordre de préférence.
const INTERMEDIAIRES: Scene["type"][] = ["chiffre", "points", "citation"];

type Choix = Pick<Film, "da" | "scenes"> & { tempsForts?: boolean };
type Options = { transparent?: boolean };
type Role = "accroche" | "fin" | "intermediaire";

function roles(f: Choix, o: Options): (Role | null)[] {
  const n = f.scenes.length;
  const sortie: (Role | null)[] = f.scenes.map(() => null);
  if (f.tempsForts === false || o.transparent || !themesFort(f.da).length) return sortie;
  const fond = (i: number) => (f.scenes[i] as { fond?: "normal" | "fort" }).fond;
  const permis = (i: number) => TYPES_FORTS.has(f.scenes[i].type);
  const iAccroche = f.scenes.findIndex((s) => s.type === "accroche");
  const iFin = f.scenes.at(-1)?.type === "fin" ? n - 1 : -1;
  if (iAccroche >= 0 && fond(iAccroche) !== "normal") sortie[iAccroche] = "accroche";
  if (iFin >= 0 && fond(iFin) !== "normal") sortie[iFin] = "fin";
  // Demandes explicites ailleurs : elles tiennent lieu de scène intermédiaire.
  let explicite = false;
  f.scenes.forEach((_, i) => {
    if (fond(i) === "fort" && permis(i) && sortie[i] === null) { sortie[i] = "intermediaire"; explicite = true; }
  });
  if (explicite || n <= 5) return sortie;
  const voisine = (i: number) => sortie.some((r, j) => r !== null && Math.abs(i - j) < 2);
  // Hors de toute scène forte d'abord (le temps fort se voit quand il tranche) ; collée à une autre seulement faute de mieux.
  let meilleur = -1;
  for (const ecartee of [true, false]) {
    for (const type of INTERMEDIAIRES) {
      const choix = f.scenes.map((_, i) => i).filter((i) => f.scenes[i].type === type && fond(i) === undefined && !(ecartee && voisine(i)));
      if (!choix.length) continue;
      meilleur = choix.sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2))[0];
      break;
    }
    if (meilleur >= 0) break;
  }
  if (meilleur >= 0) sortie[meilleur] = "intermediaire";
  return sortie;
}

export const scenesFortes = (f: Choix, o: Options = {}): boolean[] => roles(f, o).map((r) => r !== null);

// Thème de la scène i, ou null : l'intermédiaire prend le second thème quand il y en a un, pour varier.
export function themeDeScene(f: Choix, i: number, o: Options = {}): ThemeFort | null {
  const r = roles(f, o)[i];
  if (!r) return null;
  const themes = themesFort(f.da);
  return r === "intermediaire" ? themes[1] ?? themes[0] : themes[0];
}

// Raccord : la scène qui part laisse voir, derrière elle, le fond de celle qui arrive, et inversement. Une coupe
// d'un fond clair vers un fond fort ne change ainsi la couleur de nulle part où l'image ne bouge pas.
export const fondsDeTransition = (fondSortante: string, fondEntrante: string) => ({ sortant: fondEntrante, entrant: fondSortante });

// Rideau : l'accent, sauf s'il se confond avec l'un des deux fonds voisins ; sinon la couleur du film la plus visible sur les deux.
export function couleurRideau(da: Pick<DA, "fond" | "texte" | "accent">, fondA: string, fondB: string): string {
  const visible = (c: string) => Math.min(contraste(c, fondA), contraste(c, fondB));
  if (visible(da.accent) >= 1.5) return da.accent;
  return [da.texte, da.fond, "#ffffff", "#111111"].sort((a, b) => visible(b) - visible(a))[0];
}
