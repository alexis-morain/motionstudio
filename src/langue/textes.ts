// Textes d'un film à traduire (lot 3.3), pur : partagé par le moteur et le service (prompt du doublage).
import type { Film, Scene } from "../film/schema";

export const TOLERANCE_LONGUEUR = 0.15;
const MARGE_MIN = 2; // caractères : sous 13 caractères, 15 % ne laisse pas même une lettre de marge

export type Slot = { chemin: string; texte: string; voix: boolean };

// ─── Extraction des textes ───────────────────────────────────────────────

// Champs qui portent du texte lu ou dit dans les scènes à gabarit ; les chemins, couleurs, durées n'y figurent pas.
const CLES_TEXTE = new Set(["nom", "lignes", "motCle", "titre", "etiquettes", "legende", "texte", "auteur", "detail", "valeur", "marque", "phrase", "cta"]);

// Clés de props libres qui portent un chemin, une couleur ou un identifiant : jamais traduites.
const CLE_TECHNIQUE = /^(id|type|classe|class|police|font|fond|couleur|color|chemin|fichier|src|url|href|icone|icon|image)$|(Couleur|Color|Fond|Chemin|Fichier|Src|Url|Href|Icone|Icon|Image)$/;

function textuelLibre(s: string): boolean {
  if (!/[\p{L}\d]/u.test(s)) return false;
  if (/^#[0-9a-f]{3,8}$/i.test(s) || /^[a-z-]+\(.*\)$/i.test(s)) return false;
  if (/^(https?:|data:|\/|\.\/)/i.test(s) || /^[\w-]+\/[\w./-]+$/.test(s)) return false;
  return !/\.(png|jpe?g|svg|webp|gif|mp4|tsx?|woff2?)$/i.test(s);
}

function parcourir(v: unknown, chemin: string[], garder: (cle: string | null, texte: string) => boolean, cle: string | null, sortie: Slot[]): void {
  if (typeof v === "string") {
    if (v.trim() && garder(cle, v)) sortie.push({ chemin: chemin.join("."), texte: v, voix: chemin[0] === "voix" });
  } else if (Array.isArray(v)) v.forEach((x, i) => parcourir(x, [...chemin, String(i)], garder, cle, sortie));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) parcourir(x, [...chemin, k], garder, k, sortie);
}

const gabarit = (cle: string | null) => !!cle && CLES_TEXTE.has(cle);
// Props libres : toute chaîne d'allure textuelle, sauf sous une clé technique.
const libre = (chemin: string[]) => (cle: string | null, texte: string) => !chemin.some((c) => CLE_TECHNIQUE.test(c)) && !(cle && CLE_TECHNIQUE.test(cle)) && textuelLibre(texte);

export function extraireTextesScene(sc: Scene): Slot[] {
  const s: Slot[] = [];
  if (sc.type === "libre") {
    parcourir(sc.voix, ["voix"], gabarit, "voix", s);
    // les clés techniques sont filtrées à chaque niveau : on parcourt les props en gardant la clé courante
    const props: Slot[] = [];
    const marcher = (v: unknown, chemin: string[], cle: string | null) => {
      if (typeof v === "string") { if (v.trim() && !(cle && CLE_TECHNIQUE.test(cle)) && textuelLibre(v)) props.push({ chemin: chemin.join("."), texte: v, voix: false }); }
      else if (Array.isArray(v)) v.forEach((x, i) => marcher(x, [...chemin, String(i)], cle));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) marcher(x, [...chemin, k], k);
    };
    marcher(sc.props, ["props"], null);
    const repli: Slot[] = [];
    if (sc.repli) parcourir(sc.repli, ["repli"], gabarit, null, repli);
    return [...props, ...repli, ...s];
  }
  parcourir(sc, [], gabarit, null, s);
  return [...s.filter((x) => !x.voix), ...s.filter((x) => x.voix)];
}

// Les textes de chaque scène, la voix off en dernier.
export function extraireTextes(f: Film): Slot[][] {
  return f.scenes.map(extraireTextesScene);
}

export const longueur = (t: string) => [...t].length;
export function bornesLongueur(texte: string): [number, number] {
  const n = longueur(texte);
  const marge = Math.max(n * TOLERANCE_LONGUEUR, MARGE_MIN);
  return [Math.max(1, Math.ceil(n - marge)), Math.floor(n + marge)];
}

