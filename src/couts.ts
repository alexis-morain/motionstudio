// Coûts d'un film : couts.json dans son dossier. Chaque appel payant (musique, images, Claude, voix) y écrit sa ligne,
// pour connaître le prix de revient d'un film ; les postes générés ont un plafond, vérifié AVANT l'appel. Partie pure
// (schéma, plafonds) dans couts-commun.ts, partagée avec le studio web.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lireCoutsTexte, type Couts } from "./couts-commun";

export { ajouterPoste, cumul, peutDepenser, PLAFONDS, POSTES, verifierPlafond, type Couts, type LigneCout, type Poste } from "./couts-commun";

export function lireCouts(dossier: string): Couts {
  const f = join(dossier, "couts.json");
  return lireCoutsTexte(existsSync(f) ? readFileSync(f, "utf8") : null);
}

export function ecrireCouts(dossier: string, c: Couts): void {
  writeFileSync(join(dossier, "couts.json"), JSON.stringify(c, null, 2));
}
