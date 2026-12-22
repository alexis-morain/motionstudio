// Dossier d'un film désigné par un outil MCP (lot 0.4) : nom simple ou chemin absolu, toujours sous films/ du projet.
// Les outils MCP n'ont ainsi ni lecture ni écriture hors du dossier d'un film, même par `..` ou un lien symbolique.
import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";

// Chemin réel de la partie existante du chemin (les dossiers à créer n'existent pas encore).
function reel(chemin: string): string {
  let existant = chemin;
  const reste: string[] = [];
  while (!existsSync(existant) && dirname(existant) !== existant) {
    reste.unshift(existant.slice(dirname(existant).length + 1));
    existant = dirname(existant);
  }
  return join(realpathSync(existant), ...reste);
}

export function dossierDuFilm(d: string, films: string): string {
  const refus = () => new Error(`dossier hors de films/ refusé : « ${d} ». Donne le nom d'un film rangé dans ${films}, ou un chemin sous ce dossier.`);
  if (!d || !d.trim()) throw refus();
  const chemin = resolve(isAbsolute(d) ? d : join(films, d));
  const base = resolve(films);
  if (!chemin.startsWith(base + sep)) throw refus();
  if (!reel(chemin).startsWith(reel(base) + sep)) throw refus();
  return chemin;
}
