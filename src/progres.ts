// Progression lisible en ligne de commande (premier usage, défaut 12) : une ligne par étape longue (étude, appel à
// Claude, aperçu, relecture), et des refus coupés à la fin d'une phrase plutôt qu'au milieu d'un mot.

// Coupe un texte à `max` caractères au plus : après la dernière phrase entière (point, point-virgule), sinon après le
// dernier mot entier, avec une ellipse.
export function couperPhrase(texte: string, max = 300): string {
  if (texte.length <= max) return texte;
  const debut = texte.slice(0, max);
  const phrase = Math.max(...[". ", " ; ", "! ", "? "].map((s) => debut.lastIndexOf(s)));
  if (phrase >= max * 0.4) return `${debut.slice(0, phrase + 1).trimEnd()} …`;
  const mot = debut.lastIndexOf(" ");
  return `${mot > 0 ? debut.slice(0, mot) : debut} …`;
}
