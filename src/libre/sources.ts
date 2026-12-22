// Textes réels des sources pour une scène libre (premier usage : « Autre outil » alors que la page de saasradar.fr
// nommait MailerLite, Lucca, Letsignit…). Le prompt ne recevait que trois paragraphes ; il reçoit maintenant les textes
// lisibles de la page. Une étiquette de remplissage absente des sources est refusée, et la part des textes affichés
// repris des sources est mesurée. Pur : partagé par le moteur et le service.
import { segmentsSansCode, textesDeProps } from "../storyboard/controles";

const normal = (t: string) => t.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?…:;,]+$/, "").trim();
const sansAccents = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

// Un segment se lit comme du texte : deux mots au moins, surtout des lettres (le reste du code est déjà écarté).
function lisible(s: string): boolean {
  const mots = s.split(/\s+/).filter((m) => (m.match(/\p{L}/gu)?.length ?? 0) >= 2);
  if (mots.length < 2) return false;
  const lettres = s.match(/[\p{L}\s]/gu)?.length ?? 0;
  // Restes de code : « __next », « $RB », fichiers .js, adresses. Un prix (« dès 3,99 $ ») reste du texte.
  return lettres / s.length >= 0.6 && !/__|\$[A-Za-z]|\.(?:js|css|woff2?)\b|https?:|\/_/.test(s);
}

// Textes lisibles de la page (etude.json › texteSource), sans scripts ni JSON, joints par « | », bornés en caractères.
export function textesDeLaPage(texte: string | undefined, caracteres = 5000): string {
  if (!texte) return "";
  const vus = new Set<string>();
  const garde: string[] = [];
  let longueur = 0;
  for (const brut of segmentsSansCode(texte)) {
    const s = brut.replace(/\s+/g, " ").trim();
    if (!lisible(s) || vus.has(s)) continue;
    vus.add(s);
    const ajout = (garde.length ? 3 : 0) + s.length;
    if (longueur + ajout > caracteres) {
      // Le segment qui déborde est coupé au dernier espace qui tient (la liste des fiches d'outils est souvent d'un seul tenant).
      const place = caracteres - longueur - (garde.length ? 3 : 0);
      const coupe = s.slice(0, place).replace(/\s+\S*$/, "");
      if (coupe.length >= 40) garde.push(coupe);
      break;
    }
    garde.push(s);
    longueur += ajout;
  }
  return garde.join(" | ");
}

const CHOSE = "(?:outil|logiciel|produit|service|solution|entreprise|client|marque|site|application|app)s?";
// Nom d'un outil absent (« Nom de l'outil », « Fiche de l'outil ») : seulement pour un logiciel. « Nom du client »,
// « Prix du produit », « Avis client » sont des intitulés de colonne ou de section, jamais accusés.
const LOGICIEL = "(?:outil|logiciel|solution|application|app)s?";
const REMPLISSAGE = [
  new RegExp(`^(?:un |une )?autres? ${CHOSE}$`),
  new RegExp(`^(?:${CHOSE}|alternatives?) (?:testee?s?|exemples?|[a-z]|\\d+)$`),
  new RegExp(`^(?:nom|fiche|logo) (?:de l'|du |de la |d'|de )?${LOGICIEL}$`),
  /^a (?:comparer|definir|completer|venir)$/,
  /^lorem ipsum/,
];

// Liste de textes de l'étude (H2, boutons, citations) pour la consigne : chaque élément coupé entre deux mots à
// `parElement` caractères, le tout borné à `total` (comme les 5 000 caractères du texte de la page).
export function bornerListe(items: string[], parElement: number, total: number): string {
  const garde: string[] = [];
  let longueur = 0;
  for (const brut of items) {
    const t = brut.replace(/\s+/g, " ").trim();
    if (!t) continue;
    const x = t.length <= parElement ? t : `${t.slice(0, parElement - 1).replace(/\s+\S*$/, "")}…`;
    const ajout = (garde.length ? 3 : 0) + x.length;
    if (longueur + ajout > total) break;
    garde.push(x);
    longueur += ajout;
  }
  return garde.join(" | ");
}

// Textes des props qui tiennent la place d'un nom absent (« Autre outil », « Outil testé », « Nom de l'outil ») et que
// les sources n'écrivent pas telles quelles.
export function etiquettesDeRemplissage(props: unknown, sources: string): string[] {
  const src = sansAccents(normal(sources));
  return textesDeProps(props).filter((t) => {
    const n = sansAccents(normal(t));
    return REMPLISSAGE.some((r) => r.test(n)) && !src.includes(n);
  });
}

// Part des textes affichés (props) écrits tels quels dans les sources, casse, apostrophes et espaces ignorés.
export function partDesSources(props: unknown, sources: string): { repris: number; total: number; absents: string[] } {
  const src = normal(sources);
  const textes = textesDeProps(props);
  const absents = textes.filter((t) => !src.includes(normal(t)));
  return { repris: textes.length - absents.length, total: textes.length, absents };
}
