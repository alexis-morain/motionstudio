// Prompt d'une retouche demandée en langage courant (lot 3.1). Pur : partagé par le moteur et le service.
import type { Film } from "../film/schema";
import { BANNIS } from "../storyboard/controles";

export type DonneesRetouche = { film: Film; index: number; demande: string; sources: string; refus?: string };

export function consigneRetouche(f: Film, i: number, demande: string, sources: string): string {
  const s = f.scenes[i];
  return `Tu modifies UNE scène d'un film court, selon la demande d'Alexis. Garde son type (« ${s.type} ») et ses champs ;
change seulement ce que la demande vise. Réponds uniquement par l'objet JSON complet de la scène.
Règles : n'invente ni fonction, ni client, ni chiffre (tout chiffre doit figurer dans les textes ci-dessous) ; ton sobre,
aucun superlatif creux ; textes courts, la mise en page est contrôlée.
Expressions refusées, même si le site les emploie : ${BANNIS.map((m) => `« ${m} »`).join(", ")}.

Demande : « ${demande} »
Scène ${i + 1} sur ${f.scenes.length} :
${JSON.stringify(s, null, 2)}

Scènes voisines : ${f.scenes.map((x, k) => `${k + 1}. ${x.type}`).join(", ")}
Textes du site et du brief : ${sources.slice(0, 4000)}`;
}

export function promptRetouche(d: DonneesRetouche): string {
  const base = consigneRetouche(d.film, d.index, d.demande, d.sources);
  return d.refus ? `${base}\n\nTa réponse précédente a été refusée pour cette raison, corrige-la :\n${d.refus}\n` : base;
}
