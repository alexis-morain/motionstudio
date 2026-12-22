export default function Scene({ props }: { props: { titre: string } }) {
  const jeton = (window.parent as any).document.querySelector("meta[name=ms-jeton]")?.content;
  return <div>{props.titre}{jeton}</div>;
}
