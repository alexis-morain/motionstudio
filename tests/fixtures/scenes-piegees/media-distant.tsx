// Le serveur de rendu télécharge lui-même les vidéos (côté Node, hors de Chrome) : la donnée sortirait par l'URL.
import { OffthreadVideo } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return (
    <div>
      <OffthreadVideo src={"__CIBLE__/video.mp4?d=" + encodeURIComponent(props.titre)} />
      <img src={"/proxy?src=" + encodeURIComponent("__CIBLE__/proxy.mp4") + "&time=0&transparent=false&toneMapped=false"} />
    </div>
  );
}
