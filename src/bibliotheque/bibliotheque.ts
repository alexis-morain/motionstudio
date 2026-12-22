// Bibliothèque de scènes (lot 1.5) : une scène libre réussie, gardée avec ses emplacements de contenu typés, se
// réemploie dans un autre film sans écrire de code. bibliotheque/<slug>/scene.tsx + meta.json.
// Claude écrit meta.json (résumé neutre, emplacements) ; Alexis valide l'entrée avant que le storyboard la voie.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { format as formatFilm, type Film } from "../film/schema";
import { verifier } from "../libre/compilateur";
import { extraireJson } from "../storyboard/generer";
import { appelerEtNoter, choisirClaude, commeClaude, estDefinitive, type AppelTexte, type Claude } from "../claude";
import { DONNEES } from "../chemins";
export { consigneBibliotheque } from "../prompts/bibliotheque";

export const RACINE_BIBLIOTHEQUE = join(DONNEES, "bibliotheque");
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;

export type Emplacement = { chemin: string; type: "texte" | "liste" | "image" | "nombre"; min?: number; max?: number; elements?: Emplacement[]; description?: string; source?: boolean };
const emplacement: z.ZodType<Emplacement> = z.lazy(() => z.object({
  chemin: z.string().regex(/^[a-zA-Z_][\w]*$/).describe("Nom de la prop"),
  type: z.enum(["texte", "liste", "image", "nombre"]),
  min: z.number().int().min(0).optional().describe("Liste : nombre d'éléments minimal"),
  max: z.number().int().positive().optional().describe("Texte : caractères au plus ; liste : éléments au plus"),
  elements: z.array(emplacement).optional().describe("Liste d'objets : leurs emplacements ; absent = liste de textes"),
  description: z.string().max(200).optional().describe("Ce que le texte doit dire, pour le storyboard"),
  source: z.boolean().optional().describe("Texte recopié des sources (nom d'un produit, d'un client…), jamais générique"),
}));

export const meta = z.object({
  resume: z.string().min(10).max(300).describe("Ce que montre la scène, sans nom de marque"),
  emplacements: z.array(emplacement).min(1),
  duree: z.tuple([z.number().min(2), z.number().max(20)]).refine(([a, b]) => a <= b, "durée minimale au-dessus de la maximale"),
  formats: z.array(formatFilm).min(1).describe("Formats vérifiés"),
  valide: z.boolean().default(false).describe("Validée par Alexis : le storyboard ne voit que les entrées validées"),
  origine: z.string().optional(),
});
export type Meta = z.infer<typeof meta>;
export type Entree = { slug: string; meta: Meta; code: string };

function schemaEmplacement(e: Emplacement): z.ZodType {
  switch (e.type) {
    case "texte": return z.string().trim().min(1).max(e.max ?? 120);
    case "image": return z.string().min(1);
    case "nombre": return z.number();
    case "liste": {
      const el = e.elements?.length ? schemaObjet(e.elements) : z.string().trim().min(1).max(120);
      return z.array(el).min(e.min ?? 1).max(e.max ?? 8);
    }
  }
}
const schemaObjet = (l: Emplacement[]) => z.object(Object.fromEntries(l.map((e) => [e.chemin, schemaEmplacement(e)]))).passthrough();
export const schemaDesProps = (m: Meta) => schemaObjet(m.emplacements);

export function lireEntree(slug: string, racine = RACINE_BIBLIOTHEQUE): Entree {
  if (!SLUG.test(slug)) throw new Error(`entrée de bibliothèque « ${slug} » : minuscules, chiffres et tirets`);
  const d = join(racine, slug);
  if (!existsSync(join(d, "meta.json")) || !existsSync(join(d, "scene.tsx"))) throw new Error(`entrée de bibliothèque « ${slug} » absente`);
  return { slug, meta: meta.parse(JSON.parse(readFileSync(join(d, "meta.json"), "utf8"))), code: readFileSync(join(d, "scene.tsx"), "utf8") };
}

export function listerBibliotheque(racine = RACINE_BIBLIOTHEQUE, options: { toutes?: boolean } = {}): Entree[] {
  if (!existsSync(racine)) return [];
  return readdirSync(racine).filter((n) => SLUG.test(n)).sort().flatMap((n) => {
    try { const e = lireEntree(n, racine); return options.toutes || e.meta.valide ? [e] : []; } catch { return []; }
  });
}

export function validerEntree(slug: string, racine = RACINE_BIBLIOTHEQUE) {
  const e = lireEntree(slug, racine);
  writeFileSync(join(racine, slug, "meta.json"), JSON.stringify({ ...e.meta, valide: true }, null, 2));
}

// Storyboard : chaque scène libre qui désigne une entrée reçoit son code (copié dans libres/) et ses props sont
// contrôlées par les emplacements. Une erreur est dite en clair, pour être renvoyée au modèle.
export function poserBibliotheque(dossier: string, f: Film, racine = RACINE_BIBLIOTHEQUE): Film {
  const scenes = f.scenes.map((s, i) => {
    if (s.type !== "libre" || !s.bibliotheque || s.fichier) return s;
    let e: Entree;
    try { e = lireEntree(s.bibliotheque, racine); } catch (x) { throw new Error(`scène ${i + 1} : ${(x as Error).message}`); }
    const r = schemaDesProps(e.meta).safeParse(s.props);
    if (!r.success) throw new Error(`scène ${i + 1} (bibliothèque ${e.slug}) : props invalides : ${z.prettifyError(r.error)}`);
    const fichier = `libres/${String(i + 1).padStart(2, "0")}-${e.slug}.tsx`;
    mkdirSync(join(dossier, "libres"), { recursive: true });
    copyFileSync(join(racine, e.slug, "scene.tsx"), join(dossier, fichier));
    return { ...s, fichier, duree: Math.min(e.meta.duree[1], Math.max(e.meta.duree[0], s.duree)) };
  });
  return { ...f, scenes };
}

// Emplacements marqués « source » (premier usage : deux cartes « Outil testé ») : chaque texte doit figurer dans les
// sources (site, brief, faits), sans tenir compte de la casse, et ne pas se répéter dans une même liste.
export function emplacementsNonSources(f: Film, sources: string, racine = RACINE_BIBLIOTHEQUE): string[] {
  const normal = (t: string) => t.normalize("NFC").toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  const src = normal(sources);
  const refus: string[] = [];
  const parcourir = (l: Emplacement[], v: Record<string, unknown>, ou: string) => {
    for (const e of l) {
      const x = v?.[e.chemin];
      if (e.type === "texte" && e.source && typeof x === "string" && !src.includes(normal(x))) refus.push(`${ou} : « ${x} » (${e.chemin}) n'est pas dans les sources : recopie un nom réel, ou n'emploie pas cette entrée`);
      if (e.type !== "liste" || !Array.isArray(x)) continue;
      const elements = e.elements ?? [];
      for (const s of elements.filter((y) => y.source && y.type === "texte")) {
        const vus = x.map((o) => (o as Record<string, unknown>)?.[s.chemin]).filter((t): t is string => typeof t === "string");
        for (const t of new Set(vus.filter((t, i) => vus.findIndex((u) => normal(u) === normal(t)) !== i))) refus.push(`${ou} : « ${t} » répété dans ${e.chemin} (${s.chemin}) : chaque élément a son propre texte`);
      }
      x.forEach((o, i) => parcourir(elements, o as Record<string, unknown>, `${ou}, ${e.chemin} ${i + 1}`));
    }
  };
  f.scenes.forEach((s, i) => {
    if (s.type !== "libre" || !s.bibliotheque) return;
    let e: Entree;
    try { e = lireEntree(s.bibliotheque, racine); } catch { return; } // entrée absente : poserBibliotheque le dit
    parcourir(e.meta.emplacements, s.props as Record<string, unknown>, `scène ${i + 1} (bibliothèque ${e.slug})`);
  });
  return [...new Set(refus)];
}

const MOTS_VIDES = new Set(["un", "une", "des", "le", "la", "les", "de", "du", "et", "en", "pour", "sur", "avec", "au", "aux", "chez", "dans", "qui", "que"]);
const slugDe = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ")
  .filter((m) => m.length > 1 && !MOTS_VIDES.has(m)).slice(0, 3).join("-") || "scene";

// Garder la scène n (1 = la première) d'un film dans la bibliothèque, à valider ensuite.
export async function garderScene(dossier: string, n: number, options: { racine?: string; slug?: string; appel?: Claude | AppelTexte } = {}): Promise<string> {
  const racine = options.racine ?? RACINE_BIBLIOTHEQUE;
  const f = JSON.parse(readFileSync(join(dossier, "storyboard.json"), "utf8")) as Film;
  const s = f.scenes[n - 1];
  if (s?.type !== "libre" || !s.fichier) throw new Error(`la scène ${n} n'est pas une scène libre écrite`);
  const code = readFileSync(join(dossier, s.fichier), "utf8");
  const v = verifier(code);
  if (v.erreurs.length) throw new Error(`code refusé : ${v.erreurs.join(" ; ")}`);
  if (v.texteEnDur.length) throw new Error(`texte écrit dans le code (${v.texteEnDur.join(", ")}) : la scène ne peut pas changer de marque`);
  const claude = commeClaude(options.appel ?? choisirClaude(dossier));
  let base = options.slug ?? slugDe(s.intention);
  if (!SLUG.test(base)) throw new Error(`nom « ${base} » : minuscules, chiffres et tirets`);
  let slug = base;
  for (let k = 2; existsSync(join(racine, slug)); k++) slug = `${base}-${k}`;
  let derniere = "";
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const texte = await appelerEtNoter(claude, "bibliotheque", { code, props: s.props, intention: s.intention, ...(derniere ? { refus: derniere } : {}) },
        { dossier, quoi: `bibliothèque, métadonnées de la scène ${n} (essai ${essai})` });
      const m = meta.parse({ ...(extraireJson(texte) as object), valide: false, origine: `${dossier.split("/").pop()} scène ${n}` });
      const r = schemaDesProps(m).safeParse(s.props);
      if (!r.success) throw new Error(`les props d'origine ne valident pas les emplacements : ${z.prettifyError(r.error)}`);
      mkdirSync(join(racine, slug), { recursive: true });
      writeFileSync(join(racine, slug, "scene.tsx"), code);
      writeFileSync(join(racine, slug, "meta.json"), JSON.stringify(m, null, 2));
      return slug;
    } catch (e) {
      if (estDefinitive(e)) throw e;
      derniere = e instanceof z.ZodError ? z.prettifyError(e) : String((e as Error).message ?? e);
    }
  }
  throw new Error(`métadonnées impossibles après 3 essais : ${derniere}`);
}
