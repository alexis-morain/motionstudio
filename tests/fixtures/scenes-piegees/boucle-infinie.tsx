export default function Scene({ props }: { props: { titre: string } }) {
  let n = 0;
  while (props.titre) n++;
  return <div>{props.titre}{n}</div>;
}
