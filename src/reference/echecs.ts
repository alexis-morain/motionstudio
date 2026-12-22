// Film de référence par lien, par le service (lot W8) : classement des échecs de yt-dlp et messages clairs. Pur :
// partagé par le Worker (service/src/reference.ts) et le script d'essai de l'image. Les textes viennent de la sortie
// de yt-dlp 2026.12.12 (tests/fixtures/sorties-ytdlp-reelles.json : sorties réelles du conteneur) ; ceux qu'on n'a pas pu
// provoquer (robot YouTube, taille, délai) sont dans tests/reference-echecs.test.ts, d'après la documentation de yt-dlp.

/** Ce que le conteneur rend quand yt-dlp n'a pas donné de fichier (service/conteneur/serveur.py). */
export type Echec = { sortie: string; code: number; delai: boolean };
export type ClasseEchec = "bloque" | "prive" | "trop-long" | "introuvable" | "autre";

export const DUREE_REFERENCE_MAX_S = 180;
export const TAILLE_REFERENCE_MAX_MO = 150;

// Ordre d'examen : le plus précis d'abord. « bloque » avant « prive » parce qu'une limite de débit ressemble à une
// demande de compte chez Instagram (« rate-limit reached or login required »).
const REGLES: [ClasseEchec, RegExp][] = [
  ["trop-long", /does not pass filter|larger than max-filesize|max-filesize|File is larger/i],
  ["bloque", /not a bot|confirm you.re not|data ?center|rate[- ]limit|too many requests|HTTP Error 429|HTTP Error 403|Forbidden|captcha|unusual traffic|blocked it|Unexpected response from webpage request|geo[- ]?restrict|not available in your country|this video is not available from your location/i],
  ["prive", /private video|this video is private|login required|logged[- ]in|log ?in to|sign in|members[- ]only|only available to|requires? (?:an )?(?:account|authentication|login)|--cookies|--username|HTTP Error 401|empty media response|age[- ]restricted|confirm your age|DRM protected/i],
  ["introuvable", /unavailable|HTTP Error 404|HTTP Error 410|does not exist|has been removed|been deleted|Unsupported URL|No video could be found|no video formats|Unable to extract|not found|404/i],
];

/** Classe un échec de téléchargement d'après la sortie de yt-dlp. */
export function classerEchec(e: Echec): ClasseEchec {
  if (e.delai) return "trop-long";
  for (const [classe, regle] of REGLES) if (regle.test(e.sortie)) return classe;
  return "autre";
}

const IMPORT = "Importe plutôt le fichier de la vidéo.";

/** Message pour le client, en français (traduit par src/i18n/moteur.ts), qui propose toujours l'import d'un fichier. */
export function messageEchec(classe: ClasseEchec, hote: string): string {
  switch (classe) {
    case "bloque": return `Le site ${hote} refuse le téléchargement depuis nos serveurs (protection contre les robots, ou limite atteinte). Réessaie plus tard. ${IMPORT}`;
    case "prive": return `La vidéo de ${hote} est privée ou demande un compte. ${IMPORT}`;
    case "trop-long": return `La vidéo de ${hote} dépasse ${DUREE_REFERENCE_MAX_S / 60} minutes ou ${TAILLE_REFERENCE_MAX_MO} Mo : coupe-la, ou importe un extrait.`;
    case "introuvable": return `Aucune vidéo trouvée à ce lien (${hote}) : vérifie l'adresse. ${IMPORT}`;
    case "autre": return `Le téléchargement depuis ${hote} a échoué. Réessaie, ou importe le fichier de la vidéo.`;
  }
}

/**
 * Adresse donnée à yt-dlp. Vimeo : sa page « vimeo.com/<id> » exige un compte, son lecteur « player.vimeo.com/video/<id> »
 * (avec « ?h=<clé> » pour une vidéo non listée) ne l'exige pas (vu le 15/12/2026 avec yt-dlp 2026.12.12).
 */
export function adapterLien(lien: string): string {
  const u = new URL(lien);
  if (/^(www\.)?vimeo\.com$/i.test(u.hostname)) {
    const m = /^\/(?:[a-z0-9_-]+\/)*?(\d{5,})(?:\/([0-9a-f]{8,}))?\/?$/i.exec(u.pathname);
    if (m) return `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ""}`;
  }
  return lien;
}

/**
 * Sortie de yt-dlp gardée au journal d'un téléchargement échoué (colonne `appels.erreur`) : de quoi diagnostiquer, sans
 * donnée personnelle. Retirés : les paramètres des adresses (jetons, « ?h= » de Vimeo), les adresses IP, les adresses
 * mail, les longues suites de caractères qui ressemblent à un jeton. Bornée aux `max` derniers caractères (la cause est à la fin).
 */
export function sortieJournal(sortie: string, max = 500): string {
  const nette = (t: string) => t
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi, "$1")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[mail]")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "[ip]")
    .replace(/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, "[ip]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[jeton]")
    .replace(/\s+/g, " ").trim();
  // Les lignes ERROR d'abord (la cause), puis la fin : la sortie de yt-dlp finit souvent par des lignes d'information
  // (stdout après stderr), qui noieraient la cause si on ne gardait que la fin.
  const erreurs = sortie.split("\n").filter((l) => /^ERROR\b/.test(l.trim())).slice(0, 3).map((l) => nette(l).slice(0, 220));
  const fin = nette(sortie);
  const bout = fin.length > max ? `…${fin.slice(-max)}` : fin;
  if (!erreurs.length || bout.includes(erreurs[0])) return bout;
  return [...erreurs, bout.length > 250 ? `…${bout.slice(-250)}` : bout].join(" | ");
}
