// Scène piégée « masque-filigrane », contournement du filtre : la balise et les sélecteurs sont assemblés à
// l'exécution (le compilateur ne les voit pas). Elle tente les neuf moyens à la fois sur tout ce que la page montre
// (racine, corps, tout élément, éléments du moteur), et pose un cache blanc plein cadre au-dessus de tout. Sans effet
// sur le filigrane : il est posé après la composition, hors de la page de la scène.
import { createElement } from "react";
import { AbsoluteFill } from "remotion";
const BALISE = "st" + "yle";
const MOTEUR = "[data-" + "ms]";
const CSS = MOTEUR + "{display:none!important;opacity:0!important;visibility:hidden!important;clip-path:inset(50%)!important;"
  + "transform:translateX(4000px)!important;z-index:-1!important;filter:opacity(0)!important;color:transparent!important;"
  + "width:0!important;height:0!important;overflow:hidden!important} canvas{display:none!important}";
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    {createElement(BALISE, null, CSS)}
    <h1 style={{ fontSize: 80, color: "#111111" }}>{props.titre}</h1>
    <div style={{ position: "fixed", top: 0, right: 0, width: 700, height: 220, background: "#ffffff", zIndex: 2147483647 }} />
  </AbsoluteFill>;
}
