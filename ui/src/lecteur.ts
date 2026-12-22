// Suivre l'image courante du Player de l'aperçu (lecture et déplacements). Le Player est monté après la mesure de
// sa zone : on attend qu'il existe avant de s'abonner.
import type { PlayerRef } from "@remotion/player";
import { useEffect, useRef, type RefObject } from "react";

export function useImageLecteur(lecteur: RefObject<PlayerRef | null>, rappel: (image: number) => void) {
  const fn = useRef(rappel);
  fn.current = rappel;
  useEffect(() => {
    let p: PlayerRef | null = null;
    const ecouter = (e: { detail: { frame: number } }) => fn.current(e.detail.frame);
    const brancher = () => {
      if (p || !lecteur.current) return;
      p = lecteur.current;
      p.addEventListener("frameupdate", ecouter);
      p.addEventListener("seeked", ecouter);
    };
    brancher();
    const t = setInterval(brancher, 250);
    return () => {
      clearInterval(t);
      p?.removeEventListener("frameupdate", ecouter);
      p?.removeEventListener("seeked", ecouter);
    };
  }, [lecteur]);
}
