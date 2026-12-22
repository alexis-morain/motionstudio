import type { ReactNode } from "react";
import { ombres } from "../film/charte";
import { useCadre, useCharte, useDA } from "./commun";

// Cadre de navigateur à plat (barre et trois points), contenu fourni. `entree` (0 → 1) le fait glisser en place :
// de la droite en paysage, du bas dans les formats empilés.
export function Navigateur({ left, top, width, hauteur, entree = 1, children, fond }: {
  left: number; top: number; width: number; hauteur: number; entree?: number; children: ReactNode; fond?: string;
}) {
  const c = useCadre();
  const ch = useCharte();
  const da = useDA();
  return (
    <div
      style={{
        position: "absolute", left, top, width, borderRadius: ch.rayonFenetre, overflow: "hidden", background: fond ?? da.fond,
        boxShadow: ombres(ch.ombreFenetre, ch.anneau),
        opacity: entree, transform: c.vertical ? `translateY(${(1 - entree) * 80}px)` : `translateX(${(1 - entree) * 80}px)`,
      }}
    >
      <div style={{ height: 46, background: ch.barre, display: "flex", alignItems: "center", gap: 10, padding: "0 20px" }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ width: 13, height: 13, borderRadius: 7, background: ch.pastilles }} />)}
      </div>
      <div style={{ height: hauteur, overflow: "hidden" }}>{children}</div>
    </div>
  );
}
