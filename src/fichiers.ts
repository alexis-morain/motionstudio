// Petits utilitaires de fichiers.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Écrit le fichier seulement si son contenu change (la date de modification d'un fichier inchangé reste la même :
// le studio et les outils qui surveillent les fichiers ne voient pas de faux changement). Rend vrai s'il a écrit.
export function ecrireSiChange(chemin: string, contenu: string): boolean {
  if (existsSync(chemin) && readFileSync(chemin, "utf8") === contenu) return false;
  writeFileSync(chemin, contenu);
  return true;
}
