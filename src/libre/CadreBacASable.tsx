// Scène libre dans le lecteur du studio (lot 0.4) : le code tourne dans une iframe `sandbox="allow-scripts"` sans
// `allow-same-origin`, servie avec une CSP sans connexion (src/libre/protocole-cadre.ts). La page du studio garde
// l'API et son jeton ; elle n'envoie au cadre que la scène et l'image à montrer, et n'affiche que ce qu'il répond.
// Cadre qui ne répond plus (boucle infinie) ou qui quitte sa page (navigation) : retiré, erreur dans l'image.
import { useEffect, useRef, useState } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useMedia } from "../film/media";
import type { Scene } from "../film/schema";
import { useCadre, useDA } from "../scenes/commun";
import { ErreurLibre } from "./ErreurLibre";
import { PREFIXE_LIBRE } from "./prefixe";
import { CHEMIN_CADRE, DELAI_CADRE_MS, lireDuCadre, type Police, type SceneCadre, type VersCadre } from "./protocole-cadre";

type Libre = Extract<Scene, { type: "libre" }>;

export function CadreBacASable({ s }: { s: Libre }) {
  // Un cadre neuf par code : une scène bloquée ne survit pas à sa correction.
  return <Cadre key={s.code} s={s} />;
}

function Cadre({ s }: { s: Libre }) {
  const image = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const da = useDA();
  const cadre = useCadre();
  const media = useMedia();
  const ref = useRef<HTMLIFrameElement>(null);
  const [pret, setPret] = useState(false);
  const [arret, setArret] = useState<string | null>(null);
  const [polices, setPolices] = useState<Police[] | null>(null);
  const attente = useRef<number | null>(null); // date de la plus ancienne image demandée sans réponse
  const chargements = useRef(0);

  const envoyer = (m: VersCadre) => ref.current?.contentWindow?.postMessage(m, "*"); // origine opaque : « * »

  // Polices de la DA lues par la page du studio (même origine) et passées en données : le cadre n'a aucune connexion.
  useEffect(() => {
    let fini = false;
    const p = (da as { police?: { fichiers: { poids: string; chemin: string }[] } | null }).police;
    Promise.all((p?.fichiers ?? []).map(async (f) => ({ famille: da.famille.split(",")[0].replace(/"/g, "").trim(), poids: f.poids, donnees: await (await fetch(media(f.chemin))).arrayBuffer() })))
      .then((l) => { if (!fini) setPolices(l); }, () => { if (!fini) setPolices([]); });
    return () => { fini = true; };
  }, [da, media]);

  useEffect(() => {
    const ecouter = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      const m = lireDuCadre(e.data);
      if (!m) return;
      if (m.ms === "pret") setPret(true);
      else if (m.ms === "image-faite") attente.current = null;
      else console.log(PREFIXE_LIBRE + JSON.stringify({ erreur: m.erreur }));
    };
    window.addEventListener("message", ecouter);
    const veille = window.setInterval(() => {
      if (attente.current !== null && Date.now() - attente.current > DELAI_CADRE_MS) {
        setArret(`la scène ne répond plus depuis ${DELAI_CADRE_MS / 1000} s : boucle infinie ou calcul trop long ; cadre retiré`);
      }
    }, 500);
    return () => { window.removeEventListener("message", ecouter); window.clearInterval(veille); };
  }, []);

  useEffect(() => {
    if (!pret || !polices) return;
    const scene: SceneCadre = {
      s, largeur: width, hauteur: height, fps, images: durationInFrames,
      da: da as unknown as Record<string, unknown>, cadre: cadre as unknown as Record<string, unknown>, modeleMedia: media("\u0000"), polices,
    };
    envoyer({ ms: "scene", scene });
  }, [pret, polices, s, width, height, fps, durationInFrames, da, cadre, media]);

  useEffect(() => {
    if (!pret || !polices) return;
    attente.current ??= Date.now();
    envoyer({ ms: "image", image });
  }, [pret, polices, image]);

  if (arret) return <ErreurLibre message={arret} />;
  return (
    <iframe
      ref={ref}
      title="scène libre"
      src={CHEMIN_CADRE}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      onLoad={() => {
        chargements.current += 1;
        // Un second chargement : le code a fait naviguer le cadre. Retiré.
        if (chargements.current > 1) setArret("la scène a tenté de quitter son cadre (navigation) ; cadre retiré");
      }}
      style={{ position: "absolute", left: 0, top: 0, width, height, border: 0, background: "transparent", pointerEvents: "none" }}
    />
  );
}
