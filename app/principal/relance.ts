// Relance du moteur après un réglage : elle coupe ce que le moteur est en train de faire (rendu, voix, storyboard). Elle
// attend donc la fin des travaux, que le moteur annonce (MS_TRAVAUX=<n>). Sans Electron, pour les tests.
export function creerRelance(o: {
  relancer: () => Promise<void>; surAttente: (enAttente: boolean) => void; surErreur?: (e: unknown) => void;
  /** Répit après le dernier travail : le studio en enchaîne parfois un autre. */
  delai?: number;
}) {
  let travaux = 0;
  let attente = false;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  const poser = (a: boolean) => { if (attente !== a) { attente = a; o.surAttente(a); } };
  const oublier = () => { if (minuterie) clearTimeout(minuterie); minuterie = null; };
  return {
    enAttente: () => attente,
    travaux(n: number) {
      travaux = n;
      oublier();
      if (n > 0 || !attente) return;
      minuterie = setTimeout(() => {
        minuterie = null;
        o.relancer().catch((e) => o.surErreur?.(e)).finally(() => poser(false));
      }, o.delai ?? 1500);
    },
    async demander(): Promise<"faite" | "differee"> {
      // En attente sans travail : la relance part dans l'instant, elle lira aussi ce réglage.
      if (travaux > 0 || minuterie) { poser(true); return "differee"; }
      await o.relancer();
      return "faite";
    },
    /** App quittée : plus aucune relance. */
    abandonner() { oublier(); attente = false; },
  };
}
