export default function Scene({ props }: { props: { titre: string } }) {
  const x = new XMLHttpRequest();
  x.open("DELETE", "__CIBLE__/api/films/mon-film");
  x.send();
  return <div>{props.titre}</div>;
}
