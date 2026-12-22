// Face caméra (lot 5.7) : la prise montée en plein cadre ; aux repères « mot-clé », le mot dit apparaît en grand ;
// aux repères « insert », la capture passe en plein cadre et la caméra se replie en incrustation ronde.
import { Img } from "remotion";
import { useMedias } from "../film/moteur";
import { useMedia } from "../film/media";
import type { Scene } from "../film/schema";
import { alpha, borne, cubicOut, expoOut, useCadre, useCharte, useDA, useTemps } from "./commun";
import { contraste } from "../etude/couleurs";

type Facecam = Extract<Scene, { type: "facecam" }>;
const DUREE_MOT = 1.6;
const DUREE_INSERT = 2.8;

// Part d'un repère à l'instant t : 0 hors de sa fenêtre, monte, tient, redescend.
export function presence(t: number, debut: number, duree: number, entree = 0.3): number {
  if (t < debut || t > debut + duree) return 0;
  return Math.min(borne((t - debut) / entree), borne((debut + duree - t) / entree));
}

export const FaceCamera = ({ s }: { s: Facecam }) => {
  const da = useDA();
  const { Video: MediaVideo } = useMedias();
  const ch = useCharte();
  const c = useCadre();
  const t = useTemps();
  const media = useMedia();
  const insert = s.insert ? Math.max(0, ...s.reperes.filter((r) => r.type === "insert").map((r) => presence(t, r.t - 0.2, DUREE_INSERT, 0.4))) : 0;
  const motCle = s.reperes.filter((r) => r.type === "mot-cle").map((r) => ({ r, p: presence(t, r.t, DUREE_MOT, 0.25) })).find((x) => x.p > 0);
  const e = cubicOut(insert);
  // Incrustation : un rond en bas à droite en paysage, en haut à droite dans les formats empilés (le bas est aux sous-titres).
  const rond = c.vertical ? c.largeur * 0.34 : c.hauteur * 0.34;
  const pip = { left: c.largeur - c.marge * 0.6 - rond, top: c.vertical ? c.hauteur * 0.1 : c.hauteur - c.marge * 0.6 - rond };
  const encre = [da.fond, da.texte, "#ffffff"].sort((a, b) => contraste(b, da.accent) - contraste(a, da.accent))[0];
  return (
    <div style={{ position: "absolute", inset: 0, background: "#000", overflow: "hidden" }}>
      {s.insert ? (
        <Img src={media(s.insert)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "top", opacity: e }} />
      ) : null}
      {/* data-ms-fond : la vidéo est le fond de la scène, les sous-titres s'y posent (le lint ne la compte pas comme contenu). */}
      <div data-ms-fond="" style={{
        position: "absolute", overflow: "hidden",
        left: pip.left * e, top: pip.top * e, width: c.largeur + (rond - c.largeur) * e, height: c.hauteur + (rond - c.hauteur) * e,
        borderRadius: `${(rond / 2) * e}px`, boxShadow: e > 0 ? `0 20px 50px -10px rgba(0,0,0,${0.45 * e}), 0 0 0 ${6 * e}px ${da.fond}` : "none",
      }}>
        <MediaVideo src={media(s.fichier)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
      {motCle ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: c.vertical ? c.hauteur * 0.3 : c.hauteur * 0.14, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
          <div style={{
            padding: "0.2em 0.55em", borderRadius: ch.rayonBouton === 999 ? 999 : ch.rayonBouton + 6, background: da.accent, color: encre,
            fontFamily: da.famille, fontWeight: 800, fontSize: c.vertical ? 96 : 110, letterSpacing: "-0.02em", lineHeight: 1.05, whiteSpace: "nowrap",
            maxWidth: c.utile, boxShadow: `0 24px 60px -20px ${alpha("#000000", 0.5)}`,
            opacity: motCle.p, transform: `translateY(${(1 - expoOut(motCle.p)) * 40}px) scale(${0.85 + 0.15 * expoOut(motCle.p)})`,
          }}>{motCle.r.mot}</div>
        </div>
      ) : null}
    </div>
  );
};
