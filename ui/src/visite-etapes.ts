// Guide du premier film (prise en main, 23/12) : logique pure, sans React ni DOM. Une étape est ancrée sur un élément
// réel de l'interface (attribut data-visite) ; le guide avance seul quand l'utilisateur fait l'action (projet créé,
// storyboard prêt, onglet Export, film rendu), jamais en arrière par le contexte. Fini ou fermé, il ne revient pas
// (« ms-visite » dans le navigateur) ; la page « Comment ça marche » le relance.

export type IdEtape = "depart" | "modele" | "duree" | "creer" | "preparation" | "scenes" | "demande" | "exporter" | "rendre" | "telecharger";
/** `ecran` : où l'étape se joue. `action` : l'utilisateur passe à la suite en faisant la vraie action, pas par Suivant. */
export type Etape = { id: IdEtape; ancre: string; ecran: "nouveau" | "film"; action?: boolean };

export const ETAPES: Etape[] = [
  { id: "depart", ancre: "depart", ecran: "nouveau" },
  { id: "modele", ancre: "modele", ecran: "nouveau" },
  { id: "duree", ancre: "duree", ecran: "nouveau" },
  { id: "creer", ancre: "creer", ecran: "nouveau", action: true },
  { id: "preparation", ancre: "preparation", ecran: "film", action: true },
  { id: "scenes", ancre: "scenes", ecran: "film" },
  { id: "demande", ancre: "demande", ecran: "film" },
  { id: "exporter", ancre: "exporter", ecran: "film", action: true },
  { id: "rendre", ancre: "rendre", ecran: "film", action: true },
  { id: "telecharger", ancre: "telecharger", ecran: "film" },
];

export type EtatVisite = { etape: IdEtape; fini: boolean; film?: string };

/** Ce que le guide sait de l'écran : la page de la route, et l'éditeur ouvert s'il y en a un (signalé par Studio). */
export type ContexteVisite = {
  page: string;
  film?: { nom: string; storyboard: boolean; travail: string | null; etat: string; onglet: string; sansSite: boolean };
};

const rang = (id: IdEtape) => ETAPES.findIndex((e) => e.id === id);
const etape = (id: IdEtape) => ETAPES[rang(id)];

export const demarrer = (): EtatVisite => ({ etape: "depart", fini: false });
export const fermer = (e: EtatVisite): EtatVisite => ({ ...e, fini: true });

export function lireEtat(brut: string | null): EtatVisite | null {
  if (!brut) return null;
  try {
    const x = JSON.parse(brut) as Partial<EtatVisite>;
    if (typeof x !== "object" || !x || typeof x.etape !== "string" || rang(x.etape as IdEtape) < 0 || typeof x.fini !== "boolean") return null;
    return { etape: x.etape as IdEtape, fini: x.fini, ...(typeof x.film === "string" && x.film ? { film: x.film } : {}) };
  } catch { return null; }
}

export function etapeSuivante(e: EtatVisite): EtatVisite {
  const i = rang(e.etape);
  return i >= ETAPES.length - 1 ? { ...e, fini: true } : { ...e, etape: ETAPES[i + 1].id };
}
export const etapePrecedente = (e: EtatVisite): EtatVisite => ({ ...e, etape: ETAPES[Math.max(0, rang(e.etape) - 1)].id });

/** Étape que l'écran montre comme atteinte ; null si l'écran ne dit rien. */
function atteinte(c: ContexteVisite): IdEtape | null {
  const f = c.film;
  if (!f) return null;
  if (f.etat === "film" && !f.travail) return "telecharger";
  if (f.storyboard && f.onglet === "export") return "rendre";
  if (f.storyboard) return "scenes";
  return "preparation";
}

export function avancerSelonContexte(e: EtatVisite, c: ContexteVisite): EtatVisite {
  if (e.fini || !c.film) return e;
  // Le premier film créé pendant le guide devient le film suivi ; ensuite, un autre film ne fait rien avancer.
  if (e.film && e.film !== c.film.nom) return e;
  if (!e.film && rang(e.etape) > rang("creer")) return e;
  const a = atteinte(c);
  if (!a || rang(a) <= rang(e.etape)) return e.film ? e : { ...e, film: c.film.nom };
  return { ...e, etape: a, film: c.film.nom };
}

export function surSonEcran(e: EtatVisite, c: ContexteVisite): boolean {
  if (etape(e.etape).ecran === "nouveau") return c.page === "nouveau";
  return !!c.film && c.film.nom === e.film;
}

export const routeDeReprise = (e: EtatVisite): string => (etape(e.etape).ecran === "film" && e.film ? `#/${e.film}` : "#/nouveau");
export const indexEtape = (e: EtatVisite) => rang(e.etape);
export const etapeDe = (e: EtatVisite) => etape(e.etape);

/** Durée obtenue face à la durée demandée à la création : rien à dire à 10 % près ou en automatique. */
export type Ecart = { sens: "plus" | "moins"; demandee: number; raison: "lecture" | "voix" | "scenes" };
export function ecartDuree(demandee: unknown, obtenue: number, voixOff: boolean): Ecart | null {
  if (typeof demandee !== "number" || !(demandee > 0)) return null;
  if (Math.abs(obtenue - demandee) <= demandee * 0.1) return null;
  const sens = obtenue > demandee ? "plus" : "moins";
  return { sens, demandee, raison: voixOff ? "voix" : sens === "plus" ? "lecture" : "scenes" };
}
