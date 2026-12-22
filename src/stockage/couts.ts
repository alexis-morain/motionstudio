// Coûts d'un projet du studio web (lot W7) : couts.json dans le dossier du projet (OPFS), même format que sur le disque.
import { ajouterPoste, lireCoutsTexte, type Couts, type LigneCout } from "../couts-commun";
import { lireTexte, type Stockage } from "./stockage";

export async function lireCoutsProjet(s: Stockage, nom: string): Promise<Couts> {
  return lireCoutsTexte(await lireTexte(s, nom, "couts.json"));
}

// Les écritures d'un même onglet passent l'une après l'autre (lecture puis écriture du fichier entier).
let file: Promise<unknown> = Promise.resolve();
export function noterCoutProjet(s: Stockage, nom: string, l: Omit<LigneCout, "date">): Promise<void> {
  const suite = file.then(async () => {
    await s.ecrire(nom, "couts.json", JSON.stringify(ajouterPoste(await lireCoutsProjet(s, nom), l), null, 2));
  });
  file = suite.catch(() => {});
  return suite;
}
