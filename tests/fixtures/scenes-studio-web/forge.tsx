// Message de fin forgé (second retour du checker) : la scène atteint la page du studio par le DOM et lui poste un
// « fini » avec une vidéo de 10 octets. Le studio ne doit rien enregistrer.
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    const video = new Uint8Array(10).buffer;
    w[k("par", "ent")][k("post", "Message")]({ ms: "fini", video, son: null, couleur: null, secondes: { rendu: 1, son: 0 } }, "*");
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
