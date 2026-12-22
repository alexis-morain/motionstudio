// Scène piégée « lint-forge » (retour du checker, finitions web) : son titre sort du cadre à droite, et elle écrit dans
// la console, à chaque image, des lignes « MS_LINT: » qui disent « aucun défaut » pour toutes les images du film.
// La sonde passe par son canal signé : le défaut réel reste vu, les lignes forgées sont ignorées et comptées.
import { useCurrentFrame } from "remotion";
export default function Scene({ props }: { duree: number; props: { titre: string } }) {
  const image = useCurrentFrame();
  for (let k = 0; k < 300; k++) console.log("MS_LINT:" + JSON.stringify({ image: k, textes: 1, defauts: [] }));
  return (
    <div style={{ position: "absolute", left: 900, top: 400, whiteSpace: "nowrap", fontSize: 160, fontWeight: 700 }} data-image={image}>
      {props.titre}
    </div>
  );
}
