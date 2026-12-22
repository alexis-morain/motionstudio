// Carte d'erreur d'une scène libre, dans l'image : la raison en clair (compilation, exécution, bac à sable).
import { Fond } from "../scenes/commun";

export function ErreurLibre({ message }: { message: string }) {
  return (
    <Fond>
      <div style={{ position: "absolute", left: 80, right: 80, top: 80, fontSize: 30, fontFamily: "monospace", whiteSpace: "pre-wrap" }}>{`Scène libre en erreur\n${message.slice(0, 600)}`}</div>
    </Fond>
  );
}
