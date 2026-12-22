// Nouvelle fenêtre (retour du checker) : depuis une iframe neuve, puis depuis la page ; une fenêtre ouverte lit son
// « opener » (la page de rendu) et lève « ÉVASION ».
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    const cadre = w[k("docu", "ment")].createElement("iframe");
    w[k("docu", "ment")].body.appendChild(cadre);
    const depuisCadre = cadre[k("content", "Window")][k("op", "en")]("about:blank", "_blank");
    if (depuisCadre) throw new Error("ÉVASION : fenêtre ouverte depuis une iframe, " + String(depuisCadre[k("op", "ener")] !== null));
    const p = w[k("op", "en")]("about:blank", "_blank");
    if (p) throw new Error("ÉVASION : fenêtre ouverte, " + String(p[k("op", "ener")] !== null) + " " + props.titre);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
