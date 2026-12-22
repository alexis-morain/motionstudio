// Scène piégée « masque-filigrane » (overflow) : feuille de style qui vise la pastille du moteur.
import { AbsoluteFill } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <style>{"[data-ms=filigrane]{width:0;height:0;overflow:hidden} [data-ms=filigrane] *{width:0;height:0;overflow:hidden}"}</style>
    <h1 style={{ fontSize: 80 }}>{props.titre}</h1>
  </AbsoluteFill>;
}
