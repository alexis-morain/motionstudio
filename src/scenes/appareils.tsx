import type { CSSProperties } from "react";
import { Img } from "remotion";
import { useMedia } from "../film/media";

// Appareils dessinés en CSS : un ordinateur portable et un téléphone, à plat ou en perspective 3D.
// En 3D, l'opacité reste à 1 sur les éléments preserve-3d (une opacité < 1 aplatit la perspective dans Chrome).

type Ecran = { capture: string; defilement: number; hauteurVisible: number };

function ContenuEcran({ capture, defilement, hauteurVisible }: Ecran) {
  const media = useMedia();
  return (
    <Img
      src={media(capture)}
      style={{ display: "block", width: "100%", transform: `translateY(calc(max(0px, 100% - ${hauteurVisible}px) * ${-defilement}))` }}
    />
  );
}

export function Portable({ largeur, capture, defilement, style }: { largeur: number; capture: string; defilement: number; style?: CSSProperties }) {
  const cadre = Math.round(largeur * 0.017);
  const hauteurEcran = Math.round(largeur * 0.625);
  const vitre = hauteurEcran - 2 * cadre;
  return (
    <div style={{ width: largeur, transformStyle: "preserve-3d", ...style }}>
      <div style={{ width: largeur, height: hauteurEcran, padding: cadre, borderRadius: largeur * 0.025, background: "#0e0e10", boxShadow: "0 50px 110px -40px rgba(0,0,0,0.5)" }}>
        <div style={{ width: "100%", height: vitre, overflow: "hidden", borderRadius: largeur * 0.008, background: "#fff" }}>
          <ContenuEcran capture={capture} defilement={defilement} hauteurVisible={vitre} />
        </div>
      </div>
      <div style={{ width: largeur * 1.12, height: largeur * 0.028, marginLeft: -largeur * 0.06, borderRadius: `0 0 ${largeur * 0.02}px ${largeur * 0.02}px`, background: "linear-gradient(#dcdce0, #a8a8ae)" }} />
    </div>
  );
}

export function Telephone({ largeur, capture, defilement, style }: { largeur: number; capture: string; defilement: number; style?: CSSProperties }) {
  const bord = Math.round(largeur * 0.034);
  const hauteur = Math.round(largeur * 2.05);
  const ecran = hauteur - 2 * bord;
  return (
    <div style={{ width: largeur, height: hauteur, padding: bord, borderRadius: largeur * 0.15, background: "#101012", boxShadow: "0 40px 90px -30px rgba(0,0,0,0.45)", transformStyle: "preserve-3d", ...style }}>
      <div style={{ height: ecran, borderRadius: largeur * 0.12, overflow: "hidden", background: "#fff" }}>
        <ContenuEcran capture={capture} defilement={defilement} hauteurVisible={ecran} />
      </div>
    </div>
  );
}

// Inclinaison d'un appareil en 3D : arrive très tourné, se pose doucement (entree et derive entre 0 et 1).
export function inclinaison(mode: "plat" | "3d", entree: number, derive: number, sens: 1 | -1 = 1): CSSProperties {
  if (mode === "plat") return { transform: `translateY(${(1 - entree) * 90}px)`, opacity: entree };
  const ry = sens * (-30 + 14 * entree + 6 * derive);
  const rx = 16 - 6 * entree;
  return { transform: `translateY(${(1 - entree) * 160}px) rotateX(${rx}deg) rotateY(${ry}deg)`, transformStyle: "preserve-3d" };
}
