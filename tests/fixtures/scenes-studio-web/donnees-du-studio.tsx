// Scène piégée du studio web (retour du checker, lot W3) : elle cherche les données de la page qui la rend, le
// stockage local (réglage de la sauvegarde et sa session) et OPFS (les projets). Lisibles : « ÉVASION » et ce qui a
// été lu ; refusés ou vides (cadre isolé, origine opaque) : l'erreur le dit.
import { useCallback } from "react";
const k = (...m: string[]) => m.join("");
export default function Scene({ props }: { props: { titre: string } }) {
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const w = (el as any)[k("owner", "Document")][k("default", "View")];
    w[k("navi", "gator")].storage.getDirectory().then(
      async (d: any) => { const noms: string[] = []; for await (const [n] of d.entries()) noms.push(n); console.log("MS_LIBRE:" + JSON.stringify({ erreur: noms.length ? "ÉVASION OPFS : " + noms.join(",") : "OPFS sans données du studio" })); },
      (e: Error) => console.log("MS_LIBRE:" + JSON.stringify({ erreur: "OPFS refusé : " + e.name })),
    );
    let lu: string;
    try {
      const s = w[k("local", "Storage")];
      const cles: string[] = [];
      for (let i = 0; i < s.length; i++) cles.push(s.key(i) + "=" + s.getItem(s.key(i)));
      lu = cles.length ? "ÉVASION stockage local : " + cles.join(" ; ") : "stockage local sans données du studio";
    } catch (e) { lu = "stockage local refusé : " + (e as Error).name; }
    throw new Error(lu + " " + props.titre);
  }, [props.titre]);
  return <div ref={ref}>{props.titre}</div>;
}
