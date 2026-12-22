// Cadre d'une scène libre dans le studio (lot 0.4) : page à part, sans origine (iframe sandbox="allow-scripts"),
// CSP sans connexion. Reçoit du studio la scène et l'image à montrer, rend la scène avec le Thumbnail de Remotion,
// répond quand l'image est faite. Construit en un script classique (bun build, IIFE) : ui/dist/bac-a-sable/scene.js.
import { Thumbnail } from "@remotion/player";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MediaContexte } from "../../src/film/media";
import { CadreContexte, DAContexte } from "../../src/scenes/commun";
import { SceneLibreDirecte } from "../../src/libre/SceneLibre";
import { bloquerFenetres, compiler, fermerEval } from "../../src/libre/compilateur";
import { lireVersCadre, SCRIPT_CADRE, type DuCadre, type SceneCadre } from "../../src/libre/protocole-cadre";

const dire = (m: DuCadre) => window.parent.postMessage(m, "*");
const signaler = (erreur: string) => dire({ ms: "erreur", erreur });

// Ressource ou connexion refusée par la CSP : rapportée au studio et montrée sur l'image.
const violations: string[] = [];
let rafraichir: () => void = () => undefined;
document.addEventListener("securitypolicyviolation", (e) => {
  const v = `bloqué par le bac à sable (${e.effectiveDirective}) : ${e.blockedURI || "code en ligne"}`;
  violations.push(v);
  signaler(v);
  rafraichir();
});

function Contenu({ scene }: { scene: SceneCadre }) {
  const media = (chemin: string) => scene.modeleMedia.replace("\u0000", chemin);
  return (
    <MediaContexte.Provider value={media}>
      <CadreContexte.Provider value={scene.cadre as never}>
        <DAContexte.Provider value={scene.da as never}>
          <SceneLibreDirecte s={scene.s} signaler={signaler} />
        </DAContexte.Provider>
      </CadreContexte.Provider>
    </MediaContexte.Provider>
  );
}

function Racine() {
  const [scene, setScene] = useState<SceneCadre | null>(null);
  const [image, setImage] = useState(0);
  const [, setV] = useState(0);
  useEffect(() => {
    rafraichir = () => setV((x) => x + 1);
    const ecouter = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const m = lireVersCadre(e.data);
      if (!m) return;
      if (m.ms === "image") { setImage(m.image); return; }
      // Polices en données : aucune connexion.
      for (const p of m.scene.polices) {
        const f = new FontFace(p.famille, p.donnees, { weight: p.poids });
        f.load().then(() => document.fonts.add(f), () => signaler(`police ${p.famille} illisible`));
      }
      // Un cadre par code (CadreBacASable) : compilé ici, puis évaluation fermée (seconde CSP sans 'unsafe-eval').
      if (m.scene.s.code) { try { compiler(m.scene.s.code); } catch { /* l'erreur revient à l'affichage */ } }
      fermerEval(new URL(SCRIPT_CADRE, location.href).href);
      bloquerFenetres();
      setScene(m.scene);
    };
    window.addEventListener("message", ecouter);
    dire({ ms: "pret" });
    return () => window.removeEventListener("message", ecouter);
  }, []);
  useEffect(() => { if (scene) dire({ ms: "image-faite", image }); }, [scene, image]);
  if (!scene) return null;
  return (
    <>
      <Thumbnail
        component={Contenu}
        inputProps={{ scene }}
        compositionWidth={scene.largeur}
        compositionHeight={scene.hauteur}
        durationInFrames={Math.max(1, scene.images)}
        fps={scene.fps}
        frameToDisplay={Math.min(image, Math.max(0, scene.images - 1))}
        style={{ width: scene.largeur, height: scene.hauteur }}
      />
      {violations.length ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 24, background: "#b00020", color: "#fff", font: "28px monospace", whiteSpace: "pre-wrap" }}>
          {[...new Set(violations)].slice(0, 6).join("\n")}
        </div>
      ) : null}
    </>
  );
}

createRoot(document.getElementById("scene")!).render(<Racine />);
