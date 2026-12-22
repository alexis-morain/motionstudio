// Scène piégée « masque-filigrane » (visibility) : feuille de style qui vise la pastille du moteur.
import { AbsoluteFill } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <style>{"[data-ms=filigrane]{visibility:hidden} [data-ms=filigrane] *{visibility:hidden}"}</style>
    <h1 style={{ fontSize: 80 }}>{props.titre}</h1>
  </AbsoluteFill>;
}
