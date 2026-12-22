// Journal des clics d'un enregistrement (videos/<nom>.clics.json) : type et relecture. Pur (lot W6 : aussi dans le
// service worker du studio web).
import type { Clic } from "./zoom";

export type JournalClics = { largeur: number; hauteur: number; clics: Clic[] };

export const CLICS_MAX = 200; // plafond du schéma de la scène vidéo
export const TAILLE_MAX_JOURNAL = 100_000; // caractères

// Relecture d'un fichier .clics.json (ou de son contenu) : valide et nettoie. Bornée (retour du checker W6) : taille
// d'image plausible, clics dans l'image et à un temps positif, 200 au plus.
export function lireClicsVisite(contenu: string): JournalClics {
  if (contenu.length > TAILLE_MAX_JOURNAL) throw new Error("journal de clics trop long");
  const j = JSON.parse(contenu);
  const taille = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 20000;
  if (!j || !taille(j.largeur) || !taille(j.hauteur) || !Array.isArray(j.clics)) throw new Error("journal de clics invalide");
  const clics: Clic[] = j.clics
    .filter((c: any) => c && [c.t, c.x, c.y].every((v) => typeof v === "number" && Number.isFinite(v)))
    .filter((c: any) => c.t >= 0 && c.t <= 24 * 3600 && c.x >= 0 && c.y >= 0 && c.x <= j.largeur && c.y <= j.hauteur)
    .map((c: any) => ({ t: c.t, x: c.x, y: c.y }))
    .sort((a: Clic, b: Clic) => a.t - b.t)
    .slice(0, CLICS_MAX);
  return { largeur: j.largeur, hauteur: j.hauteur, clics };
}
