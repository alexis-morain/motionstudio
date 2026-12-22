// Réglage « qualité maximale » de l'export définitif (décision d'Alexis du 8/12) : capture HTML-in-canvas de Chrome
// (drawElementImage), qui garde l'anti-tremblement au rendu web (essai du lot W2 : SSIM 0,994 à 0,996 contre 0,986 à
// 0,988, texte aussi stable que le rendu serveur en hauteur, 2 à 3 fois plus lent). Option seulement, jamais par défaut.
// Studio web : selon le navigateur (l'API vit sur le prototype du canevas) ; studio local : toujours, le rendu se fait
// dans le Chrome du moteur (`ms rendre --moteur web --html-in-canvas`). Pur.
export type EtatQualiteMaximale = { disponible: boolean; parDefaut: false; explication: string };

export function etatQualiteMaximale(o: { web: boolean; prototype?: object }): EtatQualiteMaximale {
  const avec = o.prototype !== undefined && "requestPaint" in o.prototype;
  if (!o.web || avec) {
    return { disponible: true, parDefaut: false, explication: "Capture « HTML-in-canvas » de Chrome : texte plus stable et image au plus près du rendu de référence, rendu 2 à 3 fois plus lent. Pour l'export définitif." };
  }
  return { disponible: false, parDefaut: false, explication: "Chrome seulement : ce navigateur n'a pas la capture « HTML-in-canvas ». Le film se rend quand même, en qualité normale." };
}

export const etatQualiteMaximaleIci = (web: boolean) =>
  etatQualiteMaximale({ web, prototype: typeof HTMLCanvasElement === "undefined" ? undefined : HTMLCanvasElement.prototype });
