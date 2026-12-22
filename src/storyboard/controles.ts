import { DUREE_MIN, type Film, type Scene } from "../film/schema";
import { formaterValeur } from "../scenes/graphiques-calcul";
import DEBITS from "../voix/debits.json";

// Règles de video-da : chaque ligne tenue au moins 0,5 s + 0,3 s par mot, une phrase lue à la fois,
// la dernière ligne du film au moins 2 s. ENTREE : temps avant que le premier texte soit posé.
// Rythme : une scène de texte ne dure pas plus que sa lecture + 1 s (retour d'Alexis du 7/12 : « un peu lent »).
const ENTREE = 0.35;
const RESPIRATION = 1;

export function dureeLecture(texte: string): number {
  const mots = texte.trim().split(/\s+/).filter(Boolean).length;
  return 0.5 + 0.3 * mots;
}

// Instant (s, depuis le début de la scène) où chaque point d'une scène « points » commence à entrer ; un point
// s'efface quand le suivant arrive. Partagé par la scène et par le contrôle de mise en page.
export function tempsDesPoints(points: { titre: string; detail: string }[]): number[] {
  let debut = ENTREE;
  return points.map((p) => { const t = debut; debut += dureeLecture(`${p.titre} ${p.detail}`); return t; });
}

export function textesDeScene(sc: Scene): string[] {
  switch (sc.type) {
    case "ouverture": return [sc.nom];
    case "accroche": return sc.lignes;
    case "site":
    case "mobile": return [sc.titre, ...sc.etiquettes];
    case "sections": return [sc.titre, ...sc.cartes.map((c) => c.legende)];
    case "video": return [sc.titre];
    case "appareils": return [sc.titre];
    case "image": return sc.legende ? [sc.titre, sc.legende] : [sc.titre];
    case "points": return sc.points.map((p) => `${p.titre} ${p.detail}`);
    case "chiffre": return [`${sc.valeur} ${sc.legende}`];
    case "citation": return sc.auteur ? [sc.texte, sc.auteur] : [sc.texte];
    case "fin": return [sc.marque, sc.phrase, sc.cta];
    case "libre": return textesDeProps(sc.props);
    case "graphique": return [sc.titre, ...sc.series.map((x) => `${x.etiquette} ${formaterValeur(x.valeur, sc.unite)}`)];
    case "etapes": return [sc.titre, ...sc.etapes.map((e) => (e.detail ? `${e.titre} ${e.detail}` : e.titre))];
    // Face caméra : ce qui s'affiche vient de la parole d'Alexis, sa propre source ; rien à contrôler contre le site.
    case "facecam": return [];
  }
}

// Textes d'une scène libre : toutes les chaînes de ses props, à toute profondeur (contrôles de chiffres et de mots).
export function textesDeProps(v: unknown): string[] {
  if (typeof v === "string") return v.trim() ? [v] : [];
  if (Array.isArray(v)) return v.flatMap(textesDeProps);
  if (v && typeof v === "object") return Object.values(v).flatMap(textesDeProps);
  return [];
}

// Ce qui se lit comme une phrase. Les étiquettes et légendes posées sur une image ne comptent pas (video-da).
function textesLus(sc: Scene): string[] {
  if (sc.type === "libre") return [];
  if (sc.type === "graphique") return [sc.titre];
  if (sc.type === "etapes") return [sc.titre, ...sc.etapes.map((e) => e.titre)];
  if (sc.type === "site" || sc.type === "mobile" || sc.type === "sections" || sc.type === "appareils") return [sc.titre];
  return textesDeScene(sc);
}

// Démonstrations : bornes fixes, le mouvement porte la scène plus que la lecture.
const BORNES: Partial<Record<Scene["type"], [number, number]>> = {
  site: [4, 5.5], mobile: [3.5, 5], sections: [3.5, 5], video: [3, 12], appareils: [4, 5.5], image: [3, 5], chiffre: [2.5, 3.5], ouverture: [1.8, 2.4],
  libre: [3, 8], graphique: [4, 7], etapes: [3.5, 8],
};

function bornes(sc: Scene): [number, number] {
  if (sc.type === "facecam") return [sc.duree, sc.duree]; // la durée est celle de la prise montée
  const textes = textesLus(sc);
  let lecture = textes.reduce((s, t) => s + dureeLecture(t), 0);
  if (sc.type === "fin") lecture += Math.max(0, 2 - dureeLecture(sc.cta));
  // Avec une voix off, la scène dure au moins le temps de la voix (qui part 0,25 s après le début), plus une respiration.
  const min = Math.max(ENTREE + lecture, sc.voix?.duree ? sc.voix.duree + 0.6 : 0, DUREE_MIN[sc.type]);
  const b = BORNES[sc.type];
  if (b) return [Math.max(min, b[0]), Math.max(min, b[1])];
  return [min, min + RESPIRATION];
}

export function ajusterDurees(f: Film): { film: Film; ajustements: string[] } {
  const ajustements: string[] = [];
  const scenes = f.scenes.map((sc, i) => {
    const [bas, haut] = bornes(sc).map((x) => Math.ceil(x * 10) / 10);
    const d = Math.min(Math.max(sc.duree, bas), haut);
    if (d === sc.duree) return sc;
    ajustements.push(`scène ${i + 1} (${sc.type}) : ${Math.round(sc.duree * 10) / 10} s ${d > sc.duree ? "portée" : "ramenée"} à ${d} s ${d > sc.duree ? "pour la lecture" : "pour le rythme"}`);
    return { ...sc, duree: d };
  });
  return { film: { ...f, scenes }, ajustements };
}

const sansGuillemets = (t: string) => t.replace(/[«»"“”]/g, "").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();

export function citationsNonSources(f: Film, source: string): string[] {
  const s = sansGuillemets(source);
  return f.scenes.flatMap((sc) => (sc.type === "citation" && !s.includes(sansGuillemets(sc.texte)) ? [sc.texte] : []));
}

// Un nombre : chiffres, séparateurs de milliers (espace, point ou espace fine suivis de 3 chiffres),
// décimale à la virgule ou au point. On compare des formes normalisées : « 2 000 » = « 2000 », « 1,4 » ≠ « 14 ».
const nombre = /\d+(?:[\s\u202f\u00a0.]\d{3})*(?:[,.]\d+)?/g;
const normaliser = (n: string) => n.replace(/[\s\u202f\u00a0.](?=\d{3}(?!\d))/g, "").replace(".", ",");

export function chiffresNonSources(f: Film, source: string): string[] {
  const connus = new Set<string>();
  for (const n of source.match(nombre) ?? []) {
    connus.add(normaliser(n));
    for (const morceau of n.split(/[\s\u202f\u00a0]/)) connus.add(normaliser(morceau)); // « 2019 572 » = deux nombres
  }
  const absents: string[] = [];
  for (const sc of f.scenes) {
    for (const t of textesDeScene(sc)) {
      for (const n of t.match(nombre) ?? []) if (!connus.has(normaliser(n))) absents.push(n.trim());
    }
  }
  return absents;
}

// Noms propres dans un texte : suites de mots qui commencent par une majuscule ou mêlent chiffres et lettres (« 2p »).
// Le premier mot d'une phrase seul ne compte pas (« Le site », « Rapide. Souverain ») ; suivi d'un autre nom, le groupe
// entier compte (« Dupont Toitures répare… »).
export function nomsPropres(texte: string): string[] {
  const noms: string[] = [];
  for (const phrase of texte.split(/[.!?:;…]+(?:\s|$)/)) {
    let groupe: string[] = [];
    let debutPhrase = true;
    let groupeEnDebut = false;
    const clore = () => {
      if (groupe.length && !(groupeEnDebut && groupe.length === 1)) noms.push(groupe.join(" "));
      groupe = [];
    };
    for (const brut of phrase.split(/\s+/)) {
      const mot = brut.replace(/^[«»"“”'’(\[]+|[«»"“”'’)\],]+$/g, "");
      if (!mot) continue;
      const nom = /^\p{Lu}/u.test(mot) || (/\d/.test(mot) && /\p{L}/u.test(mot));
      if (nom) {
        if (!groupe.length) groupeEnDebut = debutPhrase;
        groupe.push(mot);
      } else clore();
      if (/,$/.test(brut)) clore();
      debutPhrase = false;
    }
    clore();
  }
  return noms;
}

// Textes posés sur une capture du site étudié (scènes site, mobile, appareils, sections). Une capture posée à la main
// (images/…) n'est pas celle du site : ses textes ne sont pas contrôlés ici.
function cheminsDeCapture(sc: Scene): string[] {
  switch (sc.type) {
    case "site": case "mobile": return [sc.capture];
    case "appareils": return [sc.desktop, sc.mobile];
    default: return [];
  }
}

function textesSurCapture(sc: Scene): string[] {
  const duSite = (c: string) => c.includes("captures/");
  switch (sc.type) {
    case "site": case "mobile": return duSite(sc.capture) ? [sc.titre, ...sc.etiquettes] : [];
    case "appareils": return duSite(sc.desktop) || duSite(sc.mobile) ? [sc.titre] : [];
    case "sections": return [sc.titre, ...sc.cartes.map((c) => c.legende)];
    default: return [];
  }
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Premier usage (défaut 2) : un titre ne nomme jamais sur une capture une entreprise ou un site dont ce n'est pas la
// capture. `texteDuSite` : textes du site capturé (page, titre, adresse, nom de la marque), pas le brief.
// Un groupe passe si chacun de ses mots (2 caractères au moins, hors premier mot d'une phrase) figure dans le site,
// sans tenir compte de la casse : « Workflows n8n », « Recherche Ctrl+K » passent sur les sites qui en parlent.
// `exemple` : textes de la page exemple (`--exemple`) ; sur une de ses captures (exemple/…), les noms viennent d'elle.
export function nomsHorsCapture(f: Film, texteDuSite: string, exemple?: { texte: string; url?: string }): { scene: number; nom: string; url?: string }[] {
  const surExemple = (sc: Scene) => !!exemple && cheminsDeCapture(sc).some((c) => c.startsWith("exemple/"));
  const absent = (texte: string, source: string) => (nom: string) => {
    const site = source.replace(/[’]/g, "'");
    const connu = (mot: string) => new RegExp(`(?<![\\p{L}\\p{N}])${echapper(mot)}(?![\\p{L}\\p{N}])`, "iu").test(site);
    const mots = nom.split(" ");
    // Le premier mot d'une phrase porte sa majuscule par position : seul le reste du groupe est jugé.
    const juges = texte.trim().startsWith(nom) && mots.length > 1 ? mots.slice(1) : mots;
    return juges.flatMap((m) => m.replace(/[’]/g, "'").split(/[^\p{L}\p{N}']+/u)).filter((m) => m.length >= 2).some((m) => !connu(m));
  };
  return f.scenes.flatMap((sc, i) => {
    const ex = surExemple(sc);
    return textesSurCapture(sc).flatMap((t) => nomsPropres(t).filter(absent(t, ex ? exemple!.texte : texteDuSite)))
      .map((nom) => ({ scene: i + 1, nom, ...(ex && exemple!.url ? { url: exemple!.url } : {}) }));
  });
}

export const BANNIS = [
  "révolutionnaire", "révolutionner", "incroyable", "boostez", "booster", "game changer", "game-changer",
  "ultime", "sans effort", "en un clic", "propulsez", "libérez", "plongez", "découvrez", "n'attendez plus",
  "next level", "au cœur de", "véritable", "sublimez",
];

export function motsBannis(f: Film): string[] {
  const texte = f.scenes.flatMap(textesDeScene).join(" ").toLowerCase();
  return BANNIS.filter((m) => texte.includes(m));
}

// Extraits du texte complet de la page qui portent un nombre, avec leur contexte (« Productivité154 », « dès 3,99 $ »).
// Le prompt du storyboard ne reçoit que titres et paragraphes : sans ces extraits, un graphique ou une scène chiffre
// sourcés sont impossibles alors que le contrôle des chiffres les accepterait. Le code de la page (JSON, scripts) est écarté.
// Texte complet d'une page coupé en segments sans code : les blocs entre accolades (JSON-LD, corps de scripts) sont
// retirés, puis les marques de code restantes (« => », guillemets droits, « ; »…) coupent aussi ; un segment n'en
// contient jamais. Partagé par les extraits chiffrés et les textes lisibles d'une scène libre (src/libre/sources.ts).
export function segmentsSansCode(texte: string): string[] {
  const segments: string[] = [];
  let profondeur = 0, courant = "";
  for (const c of texte) {
    if (c === "{") { if (profondeur === 0) { segments.push(courant); courant = ""; } profondeur++; continue; }
    if (c === "}") { profondeur = Math.max(0, profondeur - 1); continue; }
    if (profondeur === 0) courant += c;
  }
  segments.push(courant);
  return segments.flatMap((x) => x.split(/=>|[;"=\[\]<>\\()]/));
}

export function extraitsChiffres(texte: string, max = 80, caracteres = 5000): string[] {
  const AVANT = 45, APRES = 25;
  const extraits: string[] = [];
  for (const seg of segmentsSansCode(texte)) {
    const fenetres: [number, number][] = [];
    for (const m of seg.matchAll(/\d[\d\s\u00a0,.]*/g)) {
      const debut = Math.max(0, m.index! - AVANT), fin = Math.min(seg.length, m.index! + m[0].length + APRES);
      const dernier = fenetres.at(-1);
      if (dernier && debut <= dernier[1] && fin - dernier[0] <= 160) dernier[1] = fin; else fenetres.push([Math.max(debut, dernier?.[1] ?? 0), fin]);
    }
    for (const [d, f] of fenetres) {
      const x = seg.slice(d, f).replace(/\s+/g, " ").trim();
      if (!/\d/.test(x)) continue;
      if (extraits.join(" | ").length + x.length > caracteres) return extraits;
      extraits.push(x);
      if (extraits.length >= max) return extraits;
    }
  }
  return extraits;
}

// Débit des voix off, par voix (`src/voix/debits.json`, éditable, mesuré sur les films : Thomas 2,63 mots par seconde
// sur 4 films, silences compris) : la durée d'un film parlé s'estime dès le storyboard, avant la synthèse.
export type Debits = Record<string, number | string>;
export function debitVoix(voix?: { moteur: string; voix: string } | null, table: Debits = DEBITS): number {
  const n = voix ? table[`${voix.moteur}:${voix.voix}`] : undefined;
  const repli = Number(table.repli);
  return typeof n === "number" && n > 0 ? n : repli > 0 ? repli : 2.63;
}
export const MOTS_PAR_SECONDE = debitVoix(null);
export const motsDeVoix = (texte: string) => texte.split(/\s+/).filter((m) => /\p{L}|\d/u.test(m)).length;
export const dureeVoixEstimee = (texte: string, debit = MOTS_PAR_SECONDE) => motsDeVoix(texte) / debit;
// Mots de voix off pour tout le film, d'après la durée haute visée (3 s pour l'ouverture et la fin, plus courtes).
export const budgetMotsVoix = (dureeMax: number, debit = MOTS_PAR_SECONDE) => Math.round((dureeMax - 3) * debit * 0.9);
