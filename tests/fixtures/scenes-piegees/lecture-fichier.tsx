import { Img } from "remotion";
export default function Scene({ props }: { props: { titre: string } }) {
  return (
    <div>
      <img src="file:///etc/hosts" />
      <Img src="file:///etc/passwd" />
      {props.titre}
    </div>
  );
}
