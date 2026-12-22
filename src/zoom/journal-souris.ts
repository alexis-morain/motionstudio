// Journal des clics et du curseur pendant un enregistrement d'écran sous Windows (lot 0.6) : le même JSON lignes que
// l'outil Swift du Mac (outils/clics/clics.swift), pour que `lireClicsEcran` le lise sans changement. Première ligne
// {"ecran":{"largeur":..,"hauteur":..}} (points, c'est-à-dire pixels indépendants de la définition), puis
// {"t":s,"x":pt,"y":pt,"clic":bool} : `t` en secondes depuis le début de l'enregistrement (3 décimales), x et y en
// points (1 décimale), origine en haut à gauche, positions limitées à 30 par seconde, tous les clics gardés. Pur : la
// source des événements (uiohook-napi dans le processus principal de l'app) et la conversion pixels → points sont
// injectées par app/principal/ecran.ts.
export type Taille = { largeur: number; hauteur: number };

export const DEPLACEMENTS_PAR_SECONDE = 30;

export const ligneEcran = (e: Taille) => `{"ecran":{"largeur":${Math.round(e.largeur)},"hauteur":${Math.round(e.hauteur)}}}`;
export const ligneSouris = (t: number, x: number, y: number, clic: boolean) => `{"t":${t.toFixed(3)},"x":${x.toFixed(1)},"y":${y.toFixed(1)},"clic":${clic}}`;

/** `horloge` rend les secondes écoulées depuis le début de l'enregistrement. */
export function creerJournalSouris(horloge: () => number, ecran: Taille) {
  const lignes: string[] = [ligneEcran(ecran)];
  let dernierDeplacement = -Infinity;
  return {
    lignes,
    deplacement(x: number, y: number) {
      const t = horloge();
      if (t - dernierDeplacement < 1 / DEPLACEMENTS_PAR_SECONDE) return;
      dernierDeplacement = t;
      lignes.push(ligneSouris(t, x, y, false));
    },
    clic(x: number, y: number) { lignes.push(ligneSouris(horloge(), x, y, true)); },
    contenu: () => `${lignes.join("\n")}\n`,
  };
}
