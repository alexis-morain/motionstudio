// Texte du post qui accompagne le film (lot C1). Pur : partagé par le moteur et le service.
import { BANNIS } from "../storyboard/controles";

export type DonneesPost = { textes: string[]; sources: string; url?: string; refus?: string };

export function promptPost(d: DonneesPost): string {
  return `Écris le texte du post qui accompagne ce film court sur LinkedIn, Instagram ou Facebook.
Réponds uniquement par un objet JSON { "post": "..." }.
Règles :
- même langue que les textes du film ; première ligne courte, qui dit de quoi il s'agit ; 3 à 6 phrases courtes en tout, 600 caractères au plus ;
- dis à qui cela sert et ce que cela change, puis ce qu'il faut faire ensuite${d.url ? ` ; termine par l'adresse, telle quelle : ${d.url}` : ""} ;
- n'invente rien : ni chiffre, ni client, ni fonction, ni date absents des textes ci-dessous ;
- ton simple et précis, comme une personne qui parle de son travail : aucun superlatif creux, aucun emoji, pas de mot-dièse.
Expressions refusées, même si le site les emploie : ${BANNIS.map((m) => `« ${m} »`).join(", ")}.

Textes du film, dans l'ordre :
${d.textes.map((t) => `- ${t}`).join("\n")}

Textes du site et du brief : ${d.sources.slice(0, 5000)}
${d.refus ? `\nTa réponse précédente a été refusée : ${d.refus}\nCorrige ce point.\n` : ""}`;
}
