// Dessin du filigrane (lot 1.3, retours du checker) : la pastille est peinte sur un canevas à part, jamais dans la page
// des scènes, puis posée sur chaque image du film FINI, hors de cette page : par ffmpeg côté Bun (rendu serveur,
// exports, CLI web ; image tirée de la composition « filigrane » sans scène, ou d'une page neuve sans scène), par la
// page du studio (studio web, réencodage mediabunny). Navigateur seulement (Canvas 2D).
import { melange } from "./charte";
import { couleursFiligrane, geometrieFiligrane, TEXTE_FILIGRANE } from "./filigrane-regles";
import { FIGTREE_WOFF2_BASE64 } from "./police-filigrane";

type Charte = { fond: string; texte: string; accent: string; surface?: string };
// Pas de police dans les options (cinquième retour du checker) : la pastille et sa référence sont toujours dessinées en
// Figtree, embarquée dans le moteur (src/film/police-filigrane.ts) ; la police du film (un fichier du dossier, choisi par
// l'utilisateur : une police à pictogrammes masquerait le texte) n'est jamais employée. Les couleurs restent celles du film.
export type OptionsFiligrane = {
  largeur: number; hauteur: number; // taille des images rendues (qualité comprise)
  base: { largeur: number; hauteur: number }; // taille de la composition
  da: Charte;
};
export type CanevasFiligrane = { canevas: OffscreenCanvas | HTMLCanvasElement; rect: { x: number; y: number; l: number; h: number } };

export const FAMILLE_FILIGRANE = "MS filigrane Figtree";
let policeChargee: Promise<string> | null = null;
/** Figtree chargée depuis ses octets embarqués (FontFace sur un ArrayBuffer : aucune adresse, aucune CSP en jeu). */
export function chargerFigtree(): Promise<string> {
  policeChargee ??= (async () => {
    const binaire = atob(FIGTREE_WOFF2_BASE64);
    const octets = new Uint8Array(binaire.length);
    for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
    const f = await new FontFace(FAMILLE_FILIGRANE, octets.buffer, { weight: "300 900" }).load();
    ((globalThis as unknown as { document?: Document }).document?.fonts ?? (self as unknown as { fonts: FontFaceSet }).fonts).add(f);
    return `"${FAMILLE_FILIGRANE}"`;
  })();
  return policeChargee;
}

function canevas(l: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(l, h);
  const c = document.createElement("canvas");
  c.width = l; c.height = h;
  return c;
}

/** Canevas transparent de la taille des images, la pastille en haut à droite ; `rect` : sa boîte en pixels. */
export async function dessinerFiligrane(o: OptionsFiligrane, cible?: HTMLCanvasElement): Promise<CanevasFiligrane> {
  const famille = await chargerFigtree();
  const k = o.largeur / o.base.largeur;
  const g = geometrieFiligrane(o.base.largeur, o.base.hauteur);
  const c = couleursFiligrane(o.da);
  const police = g.police * k;
  const cv = cible ?? canevas(o.largeur, o.hauteur);
  if (cible) { cible.width = o.largeur; cible.height = o.hauteur; }
  const ctx = cv.getContext("2d") as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, o.largeur, o.hauteur);
  ctx.font = `600 ${police}px ${famille}`;
  const texte = ctx.measureText(TEXTE_FILIGRANE).width;
  const padX = police * 0.72, padY = police * 0.4, point = police * 0.42, ecart = police * 0.42;
  const l = Math.round(padX * 2 + point + ecart + texte), h = Math.round(police * 1.1 + padY * 2);
  const x = Math.round(o.largeur - g.droite * k - l), y = Math.round(g.haut * k);
  ctx.beginPath();
  ctx.roundRect(x, y, l, h, h / 2);
  ctx.fillStyle = c.fond;
  ctx.fill();
  ctx.lineWidth = Math.max(1, k);
  ctx.strokeStyle = melange(c.fond, c.texte, 0.18);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + padX + point / 2, y + h / 2, point / 2, 0, Math.PI * 2);
  ctx.fillStyle = c.point;
  ctx.fill();
  ctx.fillStyle = c.texte;
  ctx.textBaseline = "middle";
  ctx.fillText(TEXTE_FILIGRANE, x + padX + point + ecart, y + h / 2 + police * 0.04);
  return { canevas: cv, rect: { x, y, l, h } };
}

/**
 * Gel des intrinsèques de la page de rendu d'un compte gratuit, avant que les scènes ne se compilent (quatrième retour
 * du checker : une scène posait `Object.prototype.then` par une clé construite et détournait les `await` du moteur
 * de rendu). Défense en profondeur seulement : le filigrane n'est plus posé dans cette page (il l'est après coup, par
 * ffmpeg côté Bun ou par la page du studio). Object.prototype rendu non extensible (voir plus bas pourquoi pas gelé) ;
 * gelés : les prototypes du noyau (Array, Promise,
 * Function et ses variantes asynchrones et génératrices, itérateurs, String, Number, Boolean, Symbol, Map, Set,
 * WeakMap, WeakSet, Date, RegExp, Error, ArrayBuffer, TypedArray), Object, Reflect, Function, JSON, Math, et les
 * classes de l'image ; les globaux correspondants sont figés sur la fenêtre. Pas les constructeurs du noyau : une
 * bibliothèque du rendu écrit `Error.stackTraceLimit` (geler `Error` fait échouer le rendu). Une scène qui tente de les
 * modifier lève une erreur (mode strict) : son rendu échoue en clair.
 */
export function gelerIntrinseques(verrouiller: () => void) {
  verrouiller();
  const g = globalThis as unknown as Record<string, { prototype?: object } | undefined>;
  const p = Object.getPrototypeOf;
  const fonctions = [function () { /* */ }, async function () { /* */ }, function* () { /* */ }, async function* () { /* */ }].map((f) => p(f));
  const iterateurs = [p([][Symbol.iterator]()), p(p([][Symbol.iterator]())), p(new Map()[Symbol.iterator]()), p(new Set()[Symbol.iterator]()), p(""[Symbol.iterator]()),
    p((function* () { /* */ })()), p(p((function* () { /* */ })())), p(Uint8Array.prototype)];
  const cibles: unknown[] = [...fonctions, ...iterateurs, Object.prototype, Object, Reflect, JSON, Math, p(Uint8Array)];
  const noms = ["Array", "Promise", "Function", "String", "Number", "Boolean", "Symbol", "Map", "Set", "WeakMap", "WeakSet", "Date", "RegExp", "Error", "TypeError",
    "RangeError", "ArrayBuffer", "Uint8Array", "Uint8ClampedArray", "Int32Array", "Float32Array", "Float64Array", "DataView",
    "CanvasRenderingContext2D", "OffscreenCanvasRenderingContext2D", "OffscreenCanvas", "HTMLCanvasElement", "VideoFrame", "ImageBitmap", "VideoEncoder", "EncodedVideoChunk"];
  // Prototypes du noyau gelés ; constructeurs gelés seulement pour l'image et Object, Reflect, Function : geler `Error`
  // casse une bibliothèque du rendu qui écrit `Error.stackTraceLimit` (essai du 8/12, rendu en échec).
  const image = new Set(["CanvasRenderingContext2D", "OffscreenCanvasRenderingContext2D", "OffscreenCanvas", "HTMLCanvasElement", "VideoFrame", "ImageBitmap", "VideoEncoder", "EncodedVideoChunk"]);
  for (const nom of noms) { const c = g[nom]; if (c) cibles.push(c.prototype, ...(image.has(nom) || nom === "Function" ? [c] : [])); }
  // Object.prototype : rendu non extensible (aucune propriété nouvelle, donc pas de `then` posé par une scène), pas
  // gelé : le geler bloque le rendu sans erreur (une bibliothèque assigne à ses objets une propriété déjà présente sur
  // Object.prototype, refusée en mode strict quand celle-ci n'est plus modifiable ; essais du 8/12).
  for (const c of cibles) if (c && c !== Object.prototype) Object.freeze(c);
  Object.preventExtensions(Object.prototype);
  // Globaux figés sur la fenêtre : ceux de l'image et Object, Reflect, Function. Figer aussi ceux du noyau (Promise,
  // Array…) bloque le rendu quand les prototypes sont gelés (essais du 8/12) ; leurs prototypes, eux, sont gelés.
  for (const nom of ["Object", "Reflect", "Function", ...image]) {
    const d = Object.getOwnPropertyDescriptor(globalThis, nom);
    if (d && d.configurable) Object.defineProperty(globalThis, nom, { value: (globalThis as Record<string, unknown>)[nom], writable: false, configurable: false, enumerable: d.enumerable });
  }
}

/** L'image posée, en PNG (contrôle du fichier rendu par le CLI), par la référence prise au chargement. */
export async function pngFiligrane(f: CanevasFiligrane): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== "undefined" && f.canevas instanceof OffscreenCanvas) return f.canevas.convertToBlob({ type: "image/png" });
  return new Promise<Blob | null>((ok) => (f.canevas as HTMLCanvasElement).toBlob(ok, "image/png"));
}
