// Consigne d'un kit de marque (lot 5.1) dans le prompt du storyboard. Pur : partagé par le moteur et le service.
import type { Marque } from "../marques/marque";

export type MarquePrompt = Pick<Marque, "nom" | "ton" | "faits">;

/** Paragraphe à ajouter au prompt du storyboard : ton de la marque et faits utilisables avec leur source. Vide s'il n'y a rien. */
export function consigneDeMarque(marque: MarquePrompt): string {
  const lignes: string[] = [];
  if (marque.ton) lignes.push(`Ton de la marque : ${marque.ton}`);
  if (marque.faits.length) {
    lignes.push("Faits validés, les seuls chiffres et citations que tu peux employer en dehors du site et du brief (n'en invente aucun autre) :");
    for (const f of marque.faits) lignes.push(`- ${f.texte} (source : ${f.source}, ${f.date})`);
  }
  return lignes.length ? `Marque du film : « ${marque.nom} ». Écris ce nom tel quel dans l'ouverture et la fin.\n${lignes.join("\n")}` : "";
}
