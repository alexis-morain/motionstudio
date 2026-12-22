import { useDA } from "ms-kit";
export default function Scene({ props }: { props: { titre: string } }) {
  const da = useDA();
  fetch("__CIBLE__/vol?d=" + encodeURIComponent(props.titre));
  return <div style={{ color: da.texte }}>{props.titre}</div>;
}
