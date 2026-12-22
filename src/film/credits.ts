// CREDITS.txt d'un film : musique (CC BY) et voix gratuite (siwis, CC BY). Pur : serveur, page de rendu et studio web.
import { creditVoixGratuite } from "../voix/piper-modeles";

export function creditsFilm(f: { musique?: { credit: string } | null; voixOff?: { moteur: string; voix: string } | null; langue?: string }): string | null {
  const lignes: string[] = [];
  if (f.musique) lignes.push(`Musique : ${f.musique.credit}`);
  if (f.voixOff?.moteur === "gratuite") {
    const c = creditVoixGratuite(f.langue ?? "fr");
    if (c) lignes.push(c);
  }
  return lignes.length ? `${lignes.join("\n")}\n` : null;
}
