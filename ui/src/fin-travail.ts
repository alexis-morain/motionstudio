// Fin d'un travail suivi par l'éditeur (audit du 25/12) : logique pure, sans React. Le bandeau « rendu lancé » ne doit
// pas rester quand le film est prêt, et un échec doit se dire avec sa raison plutôt que par un silence.
export type EtatTravail = {
  travail: { type: string } | null;
  dernierTravail?: { type: string; ok: boolean; fin: string } | null;
  journal: string[];
};

export type Annonce =
  | { ton: "ok"; type: string; film: boolean }
  | { ton: "erreur"; type: string; raison: string };

/** `suivi` : type du travail vu en cours au relevé précédent. Rend l'annonce à faire quand il vient de finir. */
export function annonceFin(suivi: string | null, d: EtatTravail): Annonce | null {
  if (!suivi || d.travail) return null;
  // Le moteur ne dit pas toujours l'issue (studio web) ; un autre type de travail fini n'est pas le nôtre.
  const issue = d.dernierTravail?.type === suivi ? d.dernierTravail : null;
  if (issue && !issue.ok) {
    const raison = [...d.journal].reverse().map((l) => l.trim()).find(Boolean) ?? "";
    return { ton: "erreur", type: suivi, raison };
  }
  return { ton: "ok", type: suivi, film: !!issue && suivi === "rendu" };
}

// Travaux qui réécrivent le storyboard sur le disque : une retouche faite pendant serait refusée à la fin.
const REECRIVENT = ["préparation", "storyboard", "voix off", "modification", "scène libre", "face caméra", "rendu"];
export const reecritLeFilm = (type: string | null | undefined): boolean => !!type && REECRIVENT.includes(type);
