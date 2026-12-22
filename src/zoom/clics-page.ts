// Clics d'un enregistrement fait dans la page (lot W6) : quand l'onglet filmé est celui du studio, ses événements
// `pointerdown` donnent les clics, datés et placés. Pur : le studio web (src/web/enregistreur.ts) note les événements,
// cette fonction les ramène dans le repère de la vidéo (pixels, secondes depuis la première image) pour src/zoom/zoom.ts.
import type { JournalClics } from "./journal";
import type { Clic, Taille } from "./zoom";

export type ClicPage = { t: number; x: number; y: number }; // t : horloge de la page (ms, performance.now), x et y : px CSS du document
export type Zone = { x: number; y: number; largeur: number; hauteur: number };

export type OptionsClicsPage = {
  debut: number; // horloge de la page (ms) de la première image enregistrée
  video: Taille; // taille de la vidéo en pixels
  zone: Zone; // région filmée, en px CSS du document (la fenêtre entière, ou l'élément découpé par Region Capture)
  duree?: number; // secondes enregistrées : les clics d'après sont écartés
};

export function journalClicsPage(clics: ClicPage[], o: OptionsClicsPage): JournalClics {
  const kx = o.video.largeur / o.zone.largeur;
  const ky = o.video.hauteur / o.zone.hauteur;
  const r = (v: number) => Math.round(v);
  const res: Clic[] = clics
    .filter((c) => [c.t, c.x, c.y].every(Number.isFinite))
    .map((c) => ({ t: Math.round(c.t - o.debut) / 1000, x: r((c.x - o.zone.x) * kx), y: r((c.y - o.zone.y) * ky) }))
    .filter((c) => c.t >= 0 && (o.duree === undefined || c.t <= o.duree) && c.x >= 0 && c.y >= 0 && c.x <= o.video.largeur && c.y <= o.video.hauteur)
    .sort((a, b) => a.t - b.t)
    .slice(0, 200); // plafond du schéma (scène vidéo)
  return { largeur: o.video.largeur, hauteur: o.video.hauteur, clics: res };
}
