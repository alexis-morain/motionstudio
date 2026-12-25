// Nombre de travaux lancés par le studio et pas encore finis, annoncé à chaque changement : l'app de bureau attend zéro
// avant de relancer le moteur (app/principal/relance.ts).
type Lancer = (args: string[], fin?: (code?: number) => void, env?: Record<string, string>) => void;

export function compterTravaux(lancer: Lancer, dire: (n: number) => void): Lancer {
  let n = 0;
  return (args, fin, env) => {
    let fini = false;
    const finir = () => { if (fini) return false; fini = true; dire(--n); return true; };
    dire(++n);
    try {
      lancer(args, (code) => { if (finir()) fin?.(code); }, env);
    } catch (e) { finir(); throw e; }
  };
}
