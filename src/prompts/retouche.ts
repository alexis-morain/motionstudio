// Prompt d'une retouche demandée en langage courant (lot 3.1). Pur : partagé par le moteur et le service.
import type { Film } from "../film/schema";
import { BANNIS } from "../storyboard/controles";

export type DonneesRetouche = { film: Film; index: number; demande: string; sources: string; refus?: string; variantes?: { nombre: number; deja: string[] } };

/** Réécritures de l'accroche à comparer (lot B5) : un angle différent chacune, en une seule réponse. */
export function consigneVariantes(f: Film, i: number, v: { nombre: number; deja: string[] }, sources: string): string {
  const s = f.scenes[i];
  return `Tu écris ${v.nombre} réécriture${v.nombre > 1 ? "s" : ""} de l'accroche d'un film court, pour que son auteur compare et choisisse.
Chaque réécriture prend un angle nettement différent : le problème que vit le client, le résultat concret qu'il obtient,
une question ou un constat qui surprend. Pas de simples synonymes. Garde le type de la scène (« ${s.type} ») et ses champs.
Réponds uniquement par un objet JSON { "variantes": [ ... ] } où chaque élément est l'objet complet de la scène.
Règles : même langue que la scène ; n'invente ni fonction, ni client, ni chiffre (tout chiffre doit figurer dans les
textes ci-dessous) ; ton sobre, aucun superlatif creux ; textes courts, la mise en page est contrôlée.
${s.voix?.texte ? "La voix off (voix.texte) suit chaque réécriture, à longueur égale.\n" : ""}Expressions refusées, même si le site les emploie : ${BANNIS.map((m) => `« ${m} »`).join(", ")}.

Scène ${i + 1} sur ${f.scenes.length}, telle qu'elle est :
${JSON.stringify(s, null, 2)}
${v.deja.length ? `\nDéjà proposées, à ne pas répéter :\n${v.deja.join("\n")}\n` : ""}
Textes du site et du brief : ${sources.slice(0, 4000)}`;
}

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
  const base = d.variantes ? consigneVariantes(d.film, d.index, d.variantes, d.sources) : consigneRetouche(d.film, d.index, d.demande, d.sources);
  return d.refus ? `${base}\n\nTa réponse précédente a été refusée pour cette raison, corrige-la :\n${d.refus}\n` : base;
}
