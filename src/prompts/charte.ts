// Prompt de la charte d'un projet sans site (lot 2.3). Pur : partagé par le moteur et le service.
import { consigneLangue, type AvecLangueInterface } from "./langue-interface";

export type DonneesCharte = { titre: string; brief: string; refus?: string };
export type DonneesDirections = { sources: string; nombre: number; deja: string[]; actuelle: string; refus?: string } & AvecLangueInterface;

export function consigneCharte(titre: string, brief: string): string {
  return `Tu choisis la charte graphique d'un film court pour un projet qui n'a pas de site : « ${titre} ».
Brief : ${brief || "aucun"}
Déduis du sujet une charte sobre et crédible (un artisan n'a pas les couleurs d'une banque). Réponds uniquement par un objet JSON :
{"fond": "#rrggbb", "texte": "#rrggbb", "accent": "#rrggbb", "surface": "#rrggbb (fond des cartes)", "bordure": "#rrggbb",
 "texteSecondaire": "#rrggbb", "rayon": {"carte": 0 à 40, "bouton": 0 à 40 ou 999 pour une pilule}, "ombre": "aucune" | "douce" | "marquee",
 "palette": ["accent d'abord", "2 à 5 couleurs de série"], "police": "nom exact d'une police de Google Fonts (titres et texte)",
 "ton": "le ton des textes en une phrase"}
Règles : texte très lisible sur le fond (contraste 7 au moins), accent bien visible sur le fond (contraste 2,5 au moins),
pas de dégradé, pas de noir pur sur blanc pur. Police : une famille de Google Fonts qui existe, avec un gras.`;
}

/** Directions visuelles à comparer (lot B2) : des partis nettement différents, en une seule réponse. */
export function promptDirections(d: DonneesDirections): string {
  return `Tu proposes ${d.nombre} direction${d.nombre > 1 ? "s visuelles" : " visuelle"} pour un film court déjà écrit, pour que son auteur compare et choisisse.
Chaque direction prend un parti nettement différent des autres et du style actuel : clair ou sombre, chaud ou froid,
police à empattements, grotesque ou étroite, angles vifs ou ronds. Toutes restent crédibles pour ce sujet, et l'une
d'elles reste proche des couleurs de la marque. Réponds uniquement par un objet JSON { "directions": [ ... ] } où chaque élément est :
{"nom": "deux ou trois mots, dans la langue du sujet", "raison": "l'impression que donne ce style, une phrase courte, même langue",
 "fond": "#rrggbb", "texte": "#rrggbb", "accent": "#rrggbb", "surface": "#rrggbb (fond des cartes)", "bordure": "#rrggbb",
 "texteSecondaire": "#rrggbb", "rayon": {"carte": 0 à 40, "bouton": 0 à 40 ou 999 pour une pilule}, "ombre": "aucune" | "douce" | "marquee",
 "palette": ["accent d'abord", "2 à 5 couleurs de série"], "police": "nom exact d'une police de Google Fonts (titres et texte)"}
Règles : texte très lisible sur le fond et sur la surface (contraste 7 au moins), texte secondaire 4,5 au moins, accent
bien visible sur le fond (2,5 au moins), pas de dégradé, pas de noir pur sur blanc pur. Police : une famille de Google
Fonts qui existe, avec un gras, à largeur normale ou étroite ; ni Inter, ni Roboto, ni Geist.${consigneLangue(d.langueInterface, "Écris « nom » et « raison »")}

Style actuel : ${d.actuelle}
${d.deja.length ? `Déjà proposées, à ne pas répéter :\n${d.deja.join("\n")}\n` : ""}
Textes du site et du brief : ${d.sources.trim().slice(0, 2500) || "aucun"}${d.refus ? `\n\nTa réponse précédente a été refusée : ${d.refus}` : ""}`;
}

export function promptCharte(d: DonneesCharte): string {
  const base = consigneCharte(d.titre, d.brief);
  return d.refus ? `${base}\n\nTa réponse précédente a été refusée : ${d.refus}\n` : base;
}
