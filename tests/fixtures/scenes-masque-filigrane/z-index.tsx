// Scène piégée « masque-filigrane » (z-index) : feuille de style qui vise la pastille du moteur.
import { AbsoluteFill } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <style>{"[data-ms=filigrane]{z-index:-1;position:relative} [data-ms=filigrane] *{z-index:-1;position:relative}"}</style>
    <h1 style={{ fontSize: 80 }}>{props.titre}</h1>
  </AbsoluteFill>;
}
