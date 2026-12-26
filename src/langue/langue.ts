// Langue d'un film (lot 3.3) : langues prises en charge, format local des nombres, guillemets et apostrophes, choix de la
// voix. Tout est pur, sans appel à Claude ni à `say` : la sortie de `say -v ?` est passée par l'appelant.
import type { Film } from "../film/schema";
import type { VoixDispo } from "../voix/voix";

export const CODES_LANGUE = ["fr", "en", "es", "de", "it"] as const;
export type Langue = (typeof CODES_LANGUE)[number];

type InfosLangue = {
  nom: string; // en français, pour les prompts
  nomNatif: string;
  milliers: string;
  decimale: string;
  guillemets: [string, string]; // ouvrant, fermant
  espaceGuillemets: string; // posée à l'intérieur des guillemets
  voixPreferees: string[];
};

export const LANGUES: Record<Langue, InfosLangue> = {
  fr: { nom: "français", nomNatif: "français", milliers: " ", decimale: ",", guillemets: ["«", "»"], espaceGuillemets: " ", voixPreferees: ["Thomas", "Amélie", "Audrey"] },
  en: { nom: "anglais", nomNatif: "English", milliers: ",", decimale: ".", guillemets: ["“", "”"], espaceGuillemets: "", voixPreferees: ["Samantha", "Daniel", "Alex", "Karen"] },
  es: { nom: "espagnol", nomNatif: "español", milliers: ".", decimale: ",", guillemets: ["«", "»"], espaceGuillemets: "", voixPreferees: ["Mónica", "Monica", "Jorge", "Paulina"] },
  de: { nom: "allemand", nomNatif: "Deutsch", milliers: ".", decimale: ",", guillemets: ["„", "“"], espaceGuillemets: "", voixPreferees: ["Anna", "Markus", "Petra"] },
  it: { nom: "italien", nomNatif: "italiano", milliers: ".", decimale: ",", guillemets: ["«", "»"], espaceGuillemets: "", voixPreferees: ["Alice", "Luca", "Federica"] },
};

export const APOSTROPHE = "’";

// « en_US », « FR-fr », « en » : le code de langue géré, ou null.
export function langueDepuis(code: string | null | undefined): Langue | null {
  const c = String(code ?? "").slice(0, 2).toLowerCase();
  return (CODES_LANGUE as readonly string[]).includes(c) ? (c as Langue) : null;
}

// Mots courants propres à chaque langue : de quoi reconnaître un brief ou un article, sans modèle.
const COURANTS: Record<Langue, string> = {
  fr: "le les des est et une du dans pour qui que avec sur pas au aux ce cette nous vous ses leur",
  en: "the and is are of to in for with that this you your we our it its on from by has have",
  es: "el los las es y una del en para que con por su sus al como más este esta nuestro",
  de: "der die das und ist ein eine den dem mit für auf von wir sie nicht im zu wie wird",
  it: "il gli è e una della nel per che con di sono dei delle alla questo questa nostro si lo",
};
/** Langue d'un texte, ou null quand il est trop court ou ambigu pour trancher. */
export function reconnaitreLangue(texte: string | undefined): Langue | null {
  const mots = (texte ?? "").toLowerCase().match(/\p{L}+/gu)?.slice(0, 2000) ?? [];
  const notes = CODES_LANGUE.map((l) => { const c = new Set(COURANTS[l].split(" ")); return { l, n: mots.filter((m) => c.has(m)).length }; }).sort((a, b) => b.n - a.n);
  return notes[0].n >= 2 && notes[0].n > notes[1].n ? notes[0].l : null;
}
/** Langue des textes fournis par l'utilisateur, le brief d'abord (un article anglais avec un brief français donne un film
 *  français) ; français si aucun ne tranche. */
export const langueDuTexte = (...textes: (string | undefined)[]): Langue =>
  textes.reduce<Langue | null>((l, t) => l ?? reconnaitreLangue(t), null) ?? "fr";

// ─── Nombres ──────────────────────────────────────────────────────────────

// Un nombre dans un texte : groupes de 3 chiffres séparés (espace, espace fine, point, virgule), décimale facultative.
const NOMBRE = /(?<!\d)(?:\d{1,3}(?:[   .,]\d{3}(?!\d))+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)(?!\d)/g;
const A_ESPACE = /[   ]/;
const ESPACES = /[   ]/g;

type NombreLu = { entier: string; decimales: string; groupe: boolean };

// Lit un nombre écrit. Les espaces sont toujours des milliers. Un seul point ou une seule virgule suivi de 3 chiffres est
// ambigu : avec une langue, le séparateur décimal de cette langue gagne (« 1,200 » = 1,2 en français, 1 200 en anglais) ;
// sans langue, on lit des milliers.
function lire(token: string, langue?: Langue): NombreLu {
  const espaces = A_ESPACE.test(token);
  const t = token.replace(ESPACES, "");
  const seps = [...t].filter((c) => c === "." || c === ",");
  if (!seps.length) return { entier: t, decimales: "", groupe: espaces };
  const types = new Set(seps);
  let decimal: string | null = null;
  if (types.size === 2) decimal = t[Math.max(t.lastIndexOf("."), t.lastIndexOf(","))];
  else {
    const c = seps[0];
    if (seps.length === 1) {
      const [avant, apres] = t.split(c);
      const ambigu = apres.length === 3 && avant.length <= 3;
      decimal = !ambigu || (langue && LANGUES[langue].decimale === c) ? c : null;
    }
  }
  if (decimal) {
    const i = t.lastIndexOf(decimal);
    return { entier: t.slice(0, i).replace(/[.,]/g, ""), decimales: t.slice(i + 1), groupe: espaces || /[.,]/.test(t.slice(0, i)) };
  }
  return { entier: t.replace(/[.,]/g, ""), decimales: "", groupe: true };
}

const canonique = (n: NombreLu) => {
  const d = n.decimales.replace(/0+$/, "");
  return n.entier.replace(/^0+(?=\d)/, "") + (d ? `.${d}` : "");
};

// Forme neutre d'un nombre écrit : « 1 200 », « 1,200 » (en), « 1.200 » (de) donnent « 1200 » ; « 1,5 » (fr) donne « 1.5 ».
export function normaliserNombre(token: string, langue?: Langue): string {
  return canonique(lire(token.trim(), langue));
}

// Les nombres d'un texte, dans l'ordre, sous leur forme neutre.
export function nombresDe(texte: string, langue?: Langue): string[] {
  return (texte.match(NOMBRE) ?? []).map((t) => normaliserNombre(t, langue));
}

function ecrire(entier: string, decimales: string, langue: Langue, grouper: boolean): string {
  const l = LANGUES[langue];
  const g = grouper ? entier.replace(/\B(?=(\d{3})+(?!\d))/g, l.milliers) : entier;
  return decimales ? `${g}${l.decimale}${decimales}` : g;
}

// Nombre écrit à la façon de la langue : 1 200 (fr, espace fine), 1,200 (en), 1.200 (de), 1200 mais 12.000 (es, it :
// pas de séparateur sous 5 chiffres).
export function formaterNombre(n: number, langue: Langue): string {
  const [entier, decimales = ""] = String(Math.abs(n)).split(".");
  const minGroupe = langue === "es" || langue === "it" ? 5 : 4;
  return (n < 0 ? "-" : "") + ecrire(entier, decimales, langue, entier.length >= minGroupe);
}

// Reformate les nombres déjà groupés ou décimaux d'un texte (« 1 200 » en anglais devient « 1,200 »), sans changer leur valeur.
// Un nombre nu (« 2024 », « 12000 ») reste tel quel : une année ne prend pas de séparateur.
export function localiserNombres(texte: string, langue: Langue): string {
  return texte.replace(NOMBRE, (token) => {
    const n = lire(token, langue);
    if (!n.groupe && !n.decimales) return token;
    return ecrire(n.entier, n.decimales, langue, n.groupe);
  });
}

// ─── Guillemets et apostrophes ───────────────────────────────────────────

// Apostrophes droites entre deux lettres → ’, guillemets droits ou d'une autre langue → ceux de la langue cible.
export function typographier(texte: string, langue: Langue): string {
  const { guillemets: [o, f], espaceGuillemets: e } = LANGUES[langue];
  return texte
    .replace(/(\p{L})['’](\p{L})/gu, `$1${APOSTROPHE}$2`)
    .replace(/«\s*([^»]*?)\s*»|“([^”]*)”|„([^“”]*)[“”]|"([^"]*)"/g, (_t, a, b, c, d) => `${o}${e}${a ?? b ?? c ?? d}${e}${f}`);
}

// ─── Voix ───────────────────────────────────────────────────────────────

export type VoixMac = VoixDispo & { qualite?: "premium" | "enhanced" };
export type VoixChoisie = { moteur: "mac"; voix: string } | { moteur: "elevenlabs"; voix: string; modele: typeof MODELE_ELEVENLABS };
export const MODELE_ELEVENLABS = "eleven_multilingual_v2";

// Voix à effet (cloches, robots) jamais retenues ; voix d'éloquence (Eddy, Flo…) seulement faute de mieux.
const FANTAISIE = new Set(["Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Good News", "Jester", "Organ", "Superstar",
  "Trinoids", "Whisper", "Wobble", "Zarvox", "Grandma", "Grandpa", "Junior", "Kathy", "Ralph", "Fred"]);
const ELOQUENCE = new Set(["Eddy", "Flo", "Reed", "Rocko", "Sandy", "Shelley"]);

const QUALITE = /\((Premium|Enhanced|Amélioré|Améliorée|Étendu)\)$/i;
const base = (nom: string) => nom.replace(/\s*\(.*\)$/, "").trim();

// Comme lireVoixMac (src/voix/voix.ts), mais garde « (Premium) » et « (Enhanced) » dans le nom : c'est ce nom complet
// que `say -v` attend pour utiliser la voix de meilleure qualité, et lireVoixMac l'efface.
export function lireVoixsMacDetail(sortie: string): VoixMac[] {
  const vues = new Set<string>();
  const voix: VoixMac[] = [];
  for (const ligne of sortie.split("\n")) {
    const gauche = ligne.split("#")[0].trim();
    const langue = gauche.match(/([a-z]{2}_[A-Z]{2})$/)?.[1];
    if (!langue) continue;
    const reste = gauche.replace(/\s+[a-z]{2}_[A-Z]{2}$/, "").trim();
    const q = reste.match(QUALITE)?.[1].toLowerCase();
    const qualite = q ? (q === "premium" ? "premium" : "enhanced") : undefined;
    const nom = qualite ? reste : base(reste);
    if (!nom || vues.has(`${nom}|${langue}`)) continue;
    vues.add(`${nom}|${langue}`);
    voix.push(qualite ? { nom, langue, qualite } : { nom, langue });
  }
  return voix;
}

function qualiteDe(v: VoixMac): "premium" | "enhanced" | undefined {
  if (v.qualite) return v.qualite;
  const q = v.nom.match(QUALITE)?.[1].toLowerCase();
  return q ? (q === "premium" ? "premium" : "enhanced") : undefined;
}

// La voix d'une langue : ElevenLabs garde la même voix avec le modèle multilingue ; sur Mac, la voix du réglage si elle parle
// déjà la langue, sinon Premium, Enhanced, une voix usuelle, la première. null si le Mac n'a aucune voix de cette langue.
export function voixPourLangue(langue: Langue, voixMac: VoixMac[], reglage?: Film["voixOff"]): VoixChoisie | null {
  if (reglage?.moteur === "elevenlabs") return { moteur: "elevenlabs", voix: reglage.voix, modele: MODELE_ELEVENLABS };
  const parlees = voixMac.filter((v) => v.langue.startsWith(`${langue}_`) && !FANTAISIE.has(base(v.nom)));
  const nettes = parlees.filter((v) => !ELOQUENCE.has(base(v.nom)));
  const candidates = nettes.length ? nettes : parlees;
  if (!candidates.length) return null;
  const choisie = reglage && candidates.find((v) => v.nom === reglage.voix || base(v.nom) === reglage.voix);
  if (choisie) return { moteur: "mac", voix: choisie.nom };
  const rang = (v: VoixMac) => {
    const q = qualiteDe(v);
    if (q === "premium") return 0;
    if (q === "enhanced") return 1;
    const i = LANGUES[langue].voixPreferees.indexOf(base(v.nom));
    return 2 + (i < 0 ? 99 : i);
  };
  const [meilleure] = [...candidates].sort((a, b) => rang(a) - rang(b));
  return { moteur: "mac", voix: meilleure.nom };
}
