// Prompt de la charte d'un projet sans site (lot 2.3). Pur : partagé par le moteur et le service.
export type DonneesCharte = { titre: string; brief: string; refus?: string };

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

export function promptCharte(d: DonneesCharte): string {
  const base = consigneCharte(d.titre, d.brief);
  return d.refus ? `${base}\n\nTa réponse précédente a été refusée : ${d.refus}\n` : base;
}
