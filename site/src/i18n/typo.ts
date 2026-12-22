// Typographie des textes affichés : apostrophes courbes, espaces insécables du français (avant : ; ? !, dans « »,
// entre un nombre et son unité). Appliquée une fois, à la construction, à tout le dictionnaire de la langue.
const NBSP = " ";
const FINE = " ";

export function typo(s: string, lang: "fr" | "en"): string {
  let t = s.replace(/'/g, "’");
  if (lang === "fr") {
    t = t
      .replace(/ ([?!;])/g, `${FINE}$1`)
      .replace(/ :/g, `${NBSP}:`)
      .replace(/« /g, `«${NBSP}`)
      .replace(/ »/g, `${NBSP}»`)
      .replace(/(\d) (s|h|Mo|min|crédits|LUFS|secondes)(?=[\s.,;:)]|$)/g, `$1${NBSP}$2`);
  }
  return t;
}

export function typoDeep<T>(v: T, lang: "fr" | "en"): T {
  if (typeof v === "string") return typo(v, lang) as T;
  if (Array.isArray(v)) return v.map((x) => typoDeep(x, lang)) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typoDeep(x, lang)])) as T;
  }
  return v;
}
