// Taille d'un titre pour que son plus long mot tienne dans la colonne (chasse moyenne prudente
// de 0,6 em par caractère en gras). Pour une ligne qui ne doit pas passer à la ligne (une marque),
// c'est tout le texte qui doit tenir.
import { decouperMots } from "../film/typographie";
const CHASSE = 0.6;
const MINIMUM = 30;

export function tailleTitre(texte: string, base: number, largeur: number, uneLigne = false): number {
  const longueur = uneLigne ? texte.length : Math.max(...decouperMots(texte).map((m) => m.length));
  const max = largeur / (CHASSE * Math.max(1, longueur));
  return Math.max(MINIMUM, Math.floor(Math.min(base, max)));
}
