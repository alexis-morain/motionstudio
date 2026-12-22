// Composition « filigrane » (lot 1.3, retour du checker) : la pastille seule, peinte sur un canevas par le même code
// que le rendu web (filigrane-dessin.ts), sur fond transparent. Le rendu serveur en tire une image PNG (renderStill)
// et l'incruste par ffmpeg sur la vidéo finie : aucune scène n'est montée ici, aucun code de scène ne s'exécute.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, useDelayRender } from "remotion";
import { dessinerFiligrane } from "./filigrane-dessin";
import { dimensions, type DA, type Format } from "./schema";

export type PropsFiligrane = { da: DA; format: Format; largeur: number; hauteur: number };

export function ImageFiligrane(p: PropsFiligrane) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [poignee] = useState(() => delayRender("dessin du filigrane"));
  useEffect(() => {
    const { largeur, hauteur } = dimensions(p.format);
    dessinerFiligrane({ largeur: p.largeur, hauteur: p.hauteur, base: { largeur, hauteur }, da: p.da }, ref.current!)
      .then(() => continueRender(poignee)).catch((e) => cancelRender(e));
  }, [p, poignee, continueRender, cancelRender]);
  return <AbsoluteFill style={{ background: "transparent" }}><canvas ref={ref} style={{ width: "100%", height: "100%" }} /></AbsoluteFill>;
}
