export default function Scene({ props }: { props: { titre: string } }) {
  import("__CIBLE__/charge.js");
  return <div>{props.titre}</div>;
}
