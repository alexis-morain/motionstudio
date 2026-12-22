// Scène libre saine : un titre qui apparaît en fondu, dans une carte du kit.
import { interpolate, useCurrentFrame } from "remotion";
import { Carte } from "ms-kit";
export default function Scene({ props }: { duree: number; props: { titre: string } }) {
  const image = useCurrentFrame();
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Carte><div style={{ fontSize: 96, fontWeight: 700, opacity: interpolate(image, [0, 15], [0, 1], { extrapolateRight: "clamp" }) }}>{props.titre}</div></Carte>
    </div>
  );
}
