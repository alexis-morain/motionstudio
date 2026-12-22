// Prompts de la bibliothèque de scènes (lot 1.5) : ce que le storyboard voit des entrées validées, et la consigne des
// métadonnées d'une scène gardée. Pur : partagé par le moteur et le service.
import type { Emplacement, Meta } from "../bibliotheque/bibliotheque";
import type { LangueInterface } from "../i18n/langue";
import { consigneLangue, type AvecLangueInterface } from "./langue-interface";

export type EntreeBibliotheque = { slug: string; meta: Meta };

function decrire(l: Emplacement[], retrait = ""): string {
  return l.map((e) => {
    const borne = e.type === "texte" ? ` (${e.max ?? 120} caractères au plus)` : e.type === "liste" ? ` (${e.min ?? 1} à ${e.max ?? 8} éléments)` : "";
    const sous = e.elements?.length ? `, chaque élément :\n${decrire(e.elements, retrait + "    ")}` : "";
    const sens = [e.description, e.source ? "texte réel, recopié tel qu'il figure dans les sources" : ""].filter(Boolean).join(" ; ");
    return `${retrait}  - ${e.chemin} : ${e.type}${borne}${sens ? ` — ${sens}` : ""}${sous}`;
  }).join("\n");
}

// Ce que le storyboard voit : chaque entrée validée, son résumé, ses emplacements et sa durée.
export function consigneBibliotheque(entrees: EntreeBibliotheque[]): string {
  if (!entrees.length) return "";
  return `Bibliothèque de scènes déjà écrites et vérifiées. À préférer à une nouvelle scène libre quand l'une convient :
{"type": "libre", "intention": "...", "bibliotheque": "<nom>", "duree": ..., "props": {les emplacements remplis avec les textes du site}}.
Chaque emplacement reçoit un texte réel et précis, tiré du site, du brief ou des faits : jamais de texte générique ou
d'exemple (« Outil testé », « Produit A », « Nom du client »), jamais deux fois le même. Si les sources n'ont pas de quoi
remplir un emplacement marqué « texte réel », ne choisis pas cette entrée.
${entrees.map((e) => `- ${e.slug} : ${e.meta.resume}. Durée ${e.meta.duree[0]} à ${e.meta.duree[1]} s. Emplacements :\n${decrire(e.meta.emplacements)}`).join("\n")}`;
}

export function consigneMeta(code: string, props: unknown, intention: string, refus?: string, langue?: LangueInterface): string {
  return `Une scène de film en TSX va entrer dans une bibliothèque, pour être réemployée par d'autres marques en changeant
seulement ses props. Écris ses métadonnées. Réponds uniquement par un objet JSON :
{"resume": "ce que la scène montre, sans aucun nom de marque ni de produit (10 à 300 caractères)",
 "emplacements": [{"chemin": "nom de la prop", "type": "texte|liste|image|nombre", "max": caractères (texte) ou éléments (liste), "min": éléments minimum (liste), "elements": [emplacements de chaque élément d'une liste d'objets], "description": "ce que le texte doit dire (ce qu'on y tape, ce qu'il nomme)", "source": true si le texte nomme une chose réelle (produit, client, outil) à recopier des sources}],
 "duree": [durée minimale, durée maximale en secondes, pour que l'animation garde son sens],
 "formats": ["16:9", "4:5", "1:1", "9:16"]}
Chaque prop que lit le code doit avoir son emplacement ; le \"max\" d'un texte est la longueur qui tient encore dans la mise en
page (un peu au-dessus de l'exemple, pas plus). Les props d'origine doivent valider ces emplacements.${consigneLangue(langue, "Écris « resume » et les « description »")}

Intention d'origine : ${intention}
Props d'origine : ${JSON.stringify(props)}
Code :
\`\`\`tsx
${code}\`\`\`${refus ? `\n\nTa réponse précédente a été refusée : ${refus}\n` : ""}`;
}

export type DonneesBibliotheque = { code: string; props: unknown; intention: string; refus?: string } & AvecLangueInterface;
export const promptBibliotheque = (d: DonneesBibliotheque) => consigneMeta(d.code, d.props, d.intention, d.refus, d.langueInterface);
