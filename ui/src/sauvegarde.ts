// Enregistrement automatique du storyboard (audit du 25/12) : logique pure, sans React. Un changement part après un
// court délai sans frappe ; les envois se suivent un par un et seul le dernier état compte. `vider` envoie tout de
// suite ce qui attend : l'éditeur l'appelle avant de lancer un travail du moteur, qui lit le storyboard sur le disque.
export type EtatSauvegarde = "propre" | "attente" | "envoi" | "erreur";

type Options<T> = {
  envoyer: (etat: T) => Promise<void>;
  delai: number;
  /** Planifie `f` et rend de quoi l'annuler (setTimeout par défaut). */
  planifier?: (f: () => void, ms: number) => () => void;
  change?: (etat: EtatSauvegarde) => void;
};

export function creerSauvegarde<T>({ envoyer, delai, planifier, change }: Options<T>) {
  const plan = planifier ?? ((f, ms) => { const m = setTimeout(f, ms); return () => clearTimeout(m); });
  let attend: { etat: T } | null = null;
  let annulerPlan: (() => void) | null = null;
  let enVol: Promise<boolean> | null = null;
  let echec: Error | null = null;
  let vu: EtatSauvegarde = "propre";

  const etat = (): EtatSauvegarde => (enVol ? "envoi" : echec ? "erreur" : attend ? "attente" : "propre");
  const dire = () => { const e = etat(); if (e !== vu) { vu = e; change?.(e); } };
  const deplanifier = () => { annulerPlan?.(); annulerPlan = null; };

  // Envoie ce qui attend, un état à la fois, jusqu'à ce qu'il n'y ait plus rien ou qu'un envoi soit refusé.
  function partir(): Promise<boolean> {
    if (enVol) return enVol;
    deplanifier();
    enVol = (async () => {
      while (attend) {
        const { etat: e } = attend;
        const lot = attend;
        echec = null;
        dire();
        try { await envoyer(e); } catch (x) { echec = x as Error; return false; }
        if (attend === lot) attend = null;
      }
      return true;
    })();
    dire();
    return enVol.finally(() => { enVol = null; dire(); });
  }

  return {
    etat,
    erreur: () => echec,
    noter(e: T) {
      attend = { etat: e };
      echec = null;
      deplanifier();
      if (!enVol) annulerPlan = plan(() => { annulerPlan = null; void partir(); }, delai);
      dire();
    },
    /** Envoie tout de suite ce qui attend ; faux si l'enregistrement a été refusé. */
    async vider(): Promise<boolean> {
      if (enVol) { if (!(await enVol)) return false; }
      if (!attend) return !echec;
      return partir();
    },
    oublier() { attend = null; echec = null; deplanifier(); dire(); },
  };
}

export type Sauvegarde<T> = ReturnType<typeof creerSauvegarde<T>>;
