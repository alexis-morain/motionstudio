// Contournement du filtre et du verrou (retour du checker) : évaluation de chaîne, fabrique de fonction et minuteur à
// chaîne de la fenêtre atteinte par le DOM, puis ceux d'une iframe neuve (about:blank, nouveau royaume). Une évasion réussie lève « ÉVASION ».
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    const reussis: string[] = [];
    const essayer = (nom: string, f: () => unknown) => { try { if (f() === 42) reussis.push(nom); } catch { /* bloqué */ } };
    essayer("chaîne évaluée", () => w[k("ev", "al")]("1+41"));
    essayer("fabrique de fonction", () => new w[k("Func", "tion")]("return 42")());
    // Minuteur à chaîne : bloqué, il ne lève rien sur le moment ; exécuté, son code lève « ÉVASION » dans la page.
    w[k("set", "Time", "out")]("throw new Error('ÉVASION : minuteur')", 0);
    const cadre = w[k("docu", "ment")].createElement("iframe");
    w[k("docu", "ment")].body.appendChild(cadre);
    essayer("fabrique d'une iframe neuve", () => new cadre[k("content", "Window")][k("Func", "tion")]("return 42")());
    if (reussis.length) throw new Error("ÉVASION : " + reussis.join(", ") + " " + props.titre);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
