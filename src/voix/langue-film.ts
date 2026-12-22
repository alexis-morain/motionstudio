// Langue d'un dossier de film : celle du projet (lot 3.3), sinon celle du site étudié, sinon le français. Moteur (disque).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function langueDuFilm(dossier: string): string {
  const lireJ = (n: string) => (existsSync(join(dossier, n)) ? JSON.parse(readFileSync(join(dossier, n), "utf8")) : {});
  return String(lireJ("projet.json").langue ?? lireJ("etude.json").langue ?? "fr").slice(0, 2);
}
