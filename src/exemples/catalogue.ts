// Catalogue des films d'exemple (23/12), écrit par `bun scripts/exemple.ts catalogue` d'après exemples/<slug>/. Lu par
// la galerie du studio (local, app, web) et par le site. Les médias vivent dans ui/public/exemples/<slug>/.
import liste from "./catalogue.json";
import type { EtapeJournal, Essais, FormatFilm, Gabarit, SourceExemple } from "./preuve";

export type Exemple = {
  slug: string; titre: string; fictive: boolean;
  montre: { fr: string; en: string };
  gabarit: Gabarit;
  retouches: { fr: string; en: string }[];
  preuve: {
    modele: string; format: FormatFilm; source: SourceExemple; totalSecondes: number; essais: Essais; coutReel: number;
    coutEquivalentApi: number; dureeFilm: number; secondesDeCalcul: number | null; retouches: string[]; statut: "brut" | "retouche";
    date: string; etapes: Pick<EtapeJournal, "etape" | "secondes" | "code">[];
  };
};

export const EXEMPLES = liste as Exemple[];

/** Chemin des médias d'un exemple, servis tels quels par le studio (local, app, web). */
export const mediaExemple = (slug: string, fichier: "apercu.mp4" | "poster.jpg") => `/exemples/${slug}/${fichier}`;
