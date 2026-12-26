// Kits de marque (lot 5.1) : marques/<slug>/marque.json garde la charte, le logo, les polices, le ton, les préférences
// de voix et de musique, et les faits validés d'une marque. Un film peut en partir sans refaire l'étude du site.
// Les chemins du kit (logo, polices) sont relatifs au dossier de la marque, comme ceux d'un film le sont à son dossier.
import { langueDuTexte, reconnaitreLangue } from "../langue/langue";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import { z } from "zod";
import type { Etude } from "../etude/etudier";
import { da, police } from "../film/schema";
import { DONNEES, RACINE } from "../chemins";

export const RACINE_MARQUES = join(DONNEES, "marques");
const FIGTREE = join(RACINE, "polices/figtree/figtree-variable.woff2");

const chemin = z.string().min(1).refine((c) => !isAbsolute(c) && !c.split(/[\\/]/).includes(".."), "chemin relatif au dossier de la marque attendu");

export const fait = z.object({
  texte: z.string().trim().min(1).max(300),
  source: z.string().trim().min(1).describe("URL de la source, ou qui a donné le fait"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date attendue en AAAA-MM-JJ"),
});

export const marqueSchema = z.object({
  nom: z.string().trim().min(1).max(60),
  // La DA du film moins ce qui vit en fichiers (logo, police), tenus plus bas.
  charte: da.omit({ police: true, logo: true }),
  logo: chemin.nullable().default(null),
  polices: z.array(police.extend({ fichiers: z.array(z.object({ poids: z.string().regex(/^\d{3}( \d{3})?$/), chemin })).min(1) })).default([]),
  langue: z.string().optional().describe("Langue du site étudié : celle des films de la marque, sauf brief dans une autre langue"),
  ton: z.string().trim().max(400).default(""),
  voix: z.object({ moteur: z.enum(["mac", "elevenlabs"]), voix: z.string().min(1) }).nullable().default(null),
  musique: z.string().min(1).nullable().default(null).describe("Nom du catalogue musiques/ ou « generee »"),
  faits: z.array(fait).default([]),
  // Captures du site de la marque (premier usage, défaut 6 : sans elles, un film de marque n'est que du texte).
  site: z.object({ url: z.string().default(""), captures: z.object({ desktop: chemin, mobile: chemin }).nullable().default(null) }).nullable().default(null),
  images: z.array(z.object({ chemin, alt: z.string().max(200).default("") })).default([]),
});

export type Marque = z.infer<typeof marqueSchema>;
export type Fait = z.infer<typeof fait>;

export function validerSlug(slug: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`slug « ${slug} » refusé : minuscules, chiffres et tirets seulement`);
  return slug;
}

const dossierMarque = (slug: string, racine: string) => join(racine, validerSlug(slug));

export function lireMarque(slug: string, racine = RACINE_MARQUES): Marque {
  const f = join(dossierMarque(slug, racine), "marque.json");
  if (!existsSync(f)) throw new Error(`marque « ${slug} » introuvable (${f})`);
  const r = marqueSchema.safeParse(JSON.parse(readFileSync(f, "utf8")));
  if (!r.success) throw new Error(`marque « ${slug} » invalide : ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" ; ")}`);
  return r.data;
}

/** Écrit marque.json (validé) ; le dossier de la marque est créé au besoin. */
export function ecrireMarque(slug: string, marque: z.input<typeof marqueSchema>, racine = RACINE_MARQUES): Marque {
  const m = marqueSchema.parse(marque);
  const d = dossierMarque(slug, racine);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "marque.json"), JSON.stringify(m, null, 2));
  return m;
}

export function listerMarques(racine = RACINE_MARQUES): { slug: string; marque: Marque }[] {
  if (!existsSync(racine)) return [];
  const sortie: { slug: string; marque: Marque }[] = [];
  for (const e of readdirSync(racine, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isDirectory() || !existsSync(join(racine, e.name, "marque.json"))) continue;
    try { sortie.push({ slug: e.name, marque: lireMarque(e.name, racine) }); } catch { /* kit invalide : ignoré de la liste */ }
  }
  return sortie;
}

function copier(depuis: string, vers: string) {
  mkdirSync(dirname(vers), { recursive: true });
  copyFileSync(depuis, vers);
}

const CHARTE_CLES = ["fond", "texte", "accent", "logoFond", "surface", "bordure", "texteSecondaire", "rayon", "ombre", "palette"] as const;

const aplatir = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
/** Nom de la marque dans le titre d'une page (« L'annuaire … – SaaS Radar », « MotionStudio : ton site, … ») : le morceau
 *  qui se retrouve dans l'adresse, sinon le plus court. */
export const nomCourt = (titre: string | undefined, url: string): string => {
  const morceaux = (titre ?? "").split(/\s[–—|·-]\s|\s?:\s/).map((x) => x.trim()).filter(Boolean);
  const hote = aplatir(url.replace(/^https?:\/\//, "").split("/")[0]);
  const deLAdresse = morceaux.find((m) => aplatir(m).length > 2 && hote.includes(aplatir(m)));
  return (deLAdresse ?? [...morceaux].sort((a, b) => a.length - b.length)[0] ?? "").slice(0, 60);
};

/**
 * Enregistre l'étude d'un film (etude.json) comme marque : charte, logo et police sont repris, les fichiers copiés dans
 * marques/<slug>/. Les faits démarrent vides. Une marque existante n'est écrasée qu'avec `ecraser` ; ses faits, son
 * ton, sa voix et sa musique sont alors conservés (seule la partie « site » est rafraîchie).
 */
export function marqueDepuisEtude(dossierFilm: string, slug: string, racine = RACINE_MARQUES, options: { ecraser?: boolean } = {}): Marque {
  const d = dossierMarque(slug, racine);
  const existe = existsSync(join(d, "marque.json"));
  if (existe && !options.ecraser) throw new Error(`la marque « ${slug} » existe déjà (remplacer demande une consigne explicite)`);
  const etude: Etude = JSON.parse(readFileSync(join(dossierFilm, "etude.json"), "utf8"));

  const charte: Record<string, unknown> = { ...etude.palette };
  if (etude.logoFond) charte.logoFond = etude.logoFond;
  for (const k of CHARTE_CLES) { const v = (etude.charte as Record<string, unknown> | undefined)?.[k]; if (v !== undefined) charte[k] = v; }

  const logo = etude.logo && existsSync(join(dossierFilm, etude.logo)) ? etude.logo : null;
  if (logo) copier(join(dossierFilm, logo), join(d, logo));
  const polices: Marque["polices"] = [];
  if (etude.police) {
    for (const f of etude.police.fichiers) if (existsSync(join(dossierFilm, f.chemin))) copier(join(dossierFilm, f.chemin), join(d, f.chemin));
    polices.push(etude.police);
  }

  const avant = existe ? lireMarque(slug, racine) : null;
  const medias = mediasDeLEtude(dossierFilm, etude, d);
  return ecrireMarque(slug, {
    nom: avant?.nom ?? (nomCourt(etude.titre, etude.url ?? "") || slug), charte: charte as Marque["charte"], logo, polices, ...(etude.langue ? { langue: etude.langue } : {}),
    ton: avant?.ton ?? "", voix: avant?.voix ?? null, musique: avant?.musique ?? null, faits: avant?.faits ?? [],
    site: medias.site ?? avant?.site ?? null, images: fusionnerImages(avant?.images ?? [], medias.images),
  }, racine);
}

// Captures et images d'une étude, copiées dans le dossier de la marque (mêmes chemins relatifs).
function mediasDeLEtude(dossierFilm: string, etude: Etude, d: string): { site: Marque["site"]; images: Marque["images"] } {
  const present = (c?: string | null) => !!c && !isAbsolute(c) && !c.split(/[\\/]/).includes("..") && existsSync(join(dossierFilm, c));
  let site: Marque["site"] = null;
  if (etude.captures && present(etude.captures.desktop) && present(etude.captures.mobile)) {
    for (const c of [etude.captures.desktop, etude.captures.mobile]) copier(join(dossierFilm, c), join(d, c));
    site = { url: etude.url ?? "", captures: { desktop: etude.captures.desktop, mobile: etude.captures.mobile } };
  }
  const images: Marque["images"] = [];
  for (const i of etude.images ?? []) {
    if (!present(i.image)) continue;
    copier(join(dossierFilm, i.image), join(d, i.image));
    images.push({ chemin: i.image, alt: i.alt ?? "" });
  }
  return { site, images };
}

const fusionnerImages = (avant: Marque["images"], apres: Marque["images"]) =>
  [...avant, ...apres.filter((x) => !avant.some((a) => a.chemin === x.chemin))];

/**
 * Ajoute à une marque existante des captures et des images : un dossier de film (son étude), ou un fichier image seul
 * (copié dans images/, `alt` pour sa description). Le reste du kit (faits, ton, charte) ne change pas.
 */
export function ajouterImagesMarque(slug: string, sources: string[], racine = RACINE_MARQUES, options: { alt?: string } = {}): Marque {
  const d = dossierMarque(slug, racine);
  let m = lireMarque(slug, racine);
  for (const src of sources) {
    if (existsSync(join(src, "etude.json"))) {
      const medias = mediasDeLEtude(src, JSON.parse(readFileSync(join(src, "etude.json"), "utf8")), d);
      m = { ...m, site: medias.site ?? m.site, images: fusionnerImages(m.images, medias.images) };
      continue;
    }
    if (!existsSync(src)) throw new Error(`image introuvable : ${src}`);
    const ext = extname(src).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new Error(`image refusée (${ext || "sans extension"}) : PNG, JPEG ou WebP`);
    const base = basename(src, extname(src)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "image";
    let chemin = `images/${base}${ext}`;
    for (let n = 2; existsSync(join(d, chemin)); n++) chemin = `images/${base}-${n}${ext}`;
    copier(src, join(d, chemin));
    m = { ...m, images: [...m.images, { chemin, alt: options.alt ?? "" }] };
  }
  return ecrireMarque(slug, m, racine);
}

/**
 * Écrit dans le dossier du film un etude.json tiré de la marque, et copie logo, polices, captures du site et images du
 * kit (sans captures : aucun site, comme etudeSansSite). texteSource porte le brief et les faits validés : ce sont les sources des contrôles du storyboard.
 */
export function etudeDepuisMarque(slug: string, dossierFilm: string, racine = RACINE_MARQUES, options: { titre?: string; brief?: string } = {}): Etude {
  const marque = lireMarque(slug, racine);
  const d = dossierMarque(slug, racine);
  mkdirSync(join(dossierFilm, "images"), { recursive: true });

  let logo: string | null = null;
  if (marque.logo && existsSync(join(d, marque.logo))) { copier(join(d, marque.logo), join(dossierFilm, marque.logo)); logo = marque.logo; }

  let police = marque.polices[0] ?? null;
  if (police) for (const f of police.fichiers) copier(join(d, f.chemin), join(dossierFilm, f.chemin));
  else {
    copier(FIGTREE, join(dossierFilm, "polices/figtree-variable.woff2"));
    police = { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] };
  }

  // Captures du site et images du kit, copiées dans le film : scènes site, mobile, appareils et image possibles.
  let captures: Etude["captures"] = null;
  const site = marque.site;
  if (site?.captures && existsSync(join(d, site.captures.desktop)) && existsSync(join(d, site.captures.mobile))) {
    for (const c of [site.captures.desktop, site.captures.mobile]) copier(join(d, c), join(dossierFilm, c));
    captures = { desktop: site.captures.desktop, mobile: site.captures.mobile };
  }
  const images: Etude["images"] = [];
  for (const i of marque.images) {
    if (!existsSync(join(d, i.chemin))) continue;
    copier(join(d, i.chemin), join(dossierFilm, i.chemin));
    images.push({ image: i.chemin, alt: i.alt });
  }

  const { fond, texte, accent, logoFond, ...charteEnrichie } = marque.charte;
  const brief = options.brief ?? "";
  const etude: Etude = {
    url: site?.url ?? "", date: new Date().toISOString(), langue: reconnaitreLangue(brief) ?? marque.langue ?? langueDuTexte(sourcesDeMarque(marque), marque.ton), titre: options.titre ?? marque.nom, description: "", h1: "", h2: [], paragraphes: [], boutons: [],
    texteSource: [brief, sourcesDeMarque(marque)].filter(Boolean).join("\n"),
    palette: { fond, texte, accent }, police, policeSource: marque.polices.length ? "site" : "repli",
    logo, logoFond: logoFond ?? null, captures, images, sections: [], citations: [],
    ...(Object.keys(charteEnrichie).length ? { charte: charteEnrichie } : {}),
  };
  writeFileSync(join(dossierFilm, "etude.json"), JSON.stringify(etude, null, 2));
  return etude;
}

/** Texte à ajouter aux sources des contrôles (chiffresNonSources, citationsNonSources) : les faits validés. */
export function sourcesDeMarque(marque: Marque): string {
  return marque.faits.map((f) => f.texte).join("\n");
}

export { consigneDeMarque } from "../prompts/marque";
