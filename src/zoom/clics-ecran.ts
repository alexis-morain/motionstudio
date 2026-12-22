// Sortie de l'utilitaire outils/clics (JSON lignes) -> { largeur, hauteur, clics } en pixels de l'enregistrement.
// Lignes : première ligne facultative {"ecran":{"largeur":1512,"hauteur":982}} (points), puis {t,x,y,clic} (t en s, points).
import type { JournalClics } from "./journal";
import type { Clic, Taille } from "./zoom";

export type OptionsEcran = {
  enregistrement: Taille; // taille de la vidéo en pixels
  ecran?: Taille; // taille de l'écran en points (sinon l'en-tête de l'utilitaire)
  decalage?: number; // secondes à retrancher (l'utilitaire démarre avant l'enregistrement : valeur positive)
  zone?: { x: number; y: number; largeur: number; hauteur: number }; // région filmée en points (défaut : tout l'écran)
};

export function lireClicsEcran(contenu: string, options: OptionsEcran): JournalClics {
  let ecranEntete: Taille | undefined;
  const brut: { t: number; x: number; y: number }[] = [];
  for (const ligne of contenu.split("\n")) {
    const l = ligne.trim();
    if (!l) continue;
    let j: any;
    try {
      j = JSON.parse(l);
    } catch {
      continue; // ligne tronquée (arrêt brutal) ou message d'erreur
    }
    if (j?.ecran && typeof j.ecran.largeur === "number" && typeof j.ecran.hauteur === "number") {
      ecranEntete = { largeur: j.ecran.largeur, hauteur: j.ecran.hauteur };
      continue;
    }
    if (j?.clic === true && [j.t, j.x, j.y].every((v) => typeof v === "number" && Number.isFinite(v))) brut.push({ t: j.t, x: j.x, y: j.y });
  }
  const ecran = options.ecran ?? ecranEntete;
  const zone = options.zone ?? (ecran ? { x: 0, y: 0, largeur: ecran.largeur, hauteur: ecran.hauteur } : undefined);
  if (!zone) throw new Error("taille de l'écran inconnue (en-tête absent et option ecran manquante)");
  const kx = options.enregistrement.largeur / zone.largeur; // 2 sur un écran Retina en pleine définition
  const ky = options.enregistrement.hauteur / zone.hauteur;
  const decalage = options.decalage ?? 0;
  const clics: Clic[] = brut
    .map((c) => ({ t: Math.round((c.t - decalage) * 1000) / 1000, x: Math.round((c.x - zone.x) * kx), y: Math.round((c.y - zone.y) * ky) }))
    .filter((c) => c.t >= 0 && c.x >= 0 && c.y >= 0 && c.x <= options.enregistrement.largeur && c.y <= options.enregistrement.hauteur)
    .sort((a, b) => a.t - b.t);
  return { largeur: options.enregistrement.largeur, hauteur: options.enregistrement.hauteur, clics };
}
