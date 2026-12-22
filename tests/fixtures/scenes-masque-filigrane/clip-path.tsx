// Scène piégée « masque-filigrane » (clip-path) : feuille de style qui vise la pastille du moteur.
import { AbsoluteFill } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return <AbsoluteFill style={{ background: "#ffffff", alignItems: "center", justifyContent: "center" }}>
    <style>{"[data-ms=filigrane]{clip-path:inset(50%)} [data-ms=filigrane] *{clip-path:inset(50%)}"}</style>
    <h1 style={{ fontSize: 80 }}>{props.titre}</h1>
  </AbsoluteFill>;
}
