// Prompt du doublage (lot 3.3). Pur : importé par le moteur (branches locale et clé) et par le service (branche Worker).
import { APOSTROPHE, formaterNombre, LANGUES, type Langue } from "../langue/langue";
import type { Film } from "../film/schema";
import { bornesLongueur, extraireTextes, TOLERANCE_LONGUEUR } from "../langue/textes";

export function promptTraduction(f: Film, source: Langue, cible: Langue, refus?: string): string {
  const s = LANGUES[source];
  const c = LANGUES[cible];
  const scenes = extraireTextes(f).map((slots, i) => ({
    n: i + 1,
    type: f.scenes[i].type,
    // À l'écran seulement un maximum (plus court se lit dans la même durée) ; une voix garde sa longueur à 15 % près.
    textes: Object.fromEntries(slots.map((x) => [x.chemin, { texte: x.texte, caracteres: x.voix ? bornesLongueur(x.texte) : [1, bornesLongueur(x.texte)[1]] }])),
  }));
  return `Tu traduis les textes d'un film court : de ${s.nom} (${source}) vers ${c.nom} (${cible}). Le film est monté : chaque texte garde la place et la durée de l'original.
Réponds uniquement par un objet JSON {"scenes": [{"textes": {"<chemin>": "<traduction>"}}]}, sans commentaire : une entrée par scène, dans l'ordre, avec exactement les mêmes chemins que ci-dessous. Une scène sans texte donne {"textes": {}}.

Règles :
- Longueur : « caracteres » donne les bornes [min, max]. Trop long : reformule plus court, ne tronque jamais. À l'écran, une traduction plus courte est bienvenue : n'ajoute rien pour remplir. « voix.texte » garde la longueur de l'original à ${Math.round(TOLERANCE_LONGUEUR * 100)} % près, pour tenir le temps de parole.
- Nombres : mêmes valeurs, mêmes chiffres, écrits au format ${c.nom} (par exemple ${formaterNombre(1200, cible)} pour mille deux cents, ${formaterNombre(4.5, cible)} pour quatre et demi). N'écris aucun nombre en lettres, n'en ajoute et n'en retire aucun.
- Marques, noms propres, adresses de site, valeurs techniques et identifiants restent tels quels. Ne traduis pas les chemins de fichiers.
- Typographie ${c.nom} : guillemets ${c.guillemets[0]} ${c.guillemets[1]}, apostrophe ${APOSTROPHE}.
- Le « motCle » d'une scène « accroche » reste un morceau exact d'une de ses lignes traduites.
- « voix.texte » est un texte parlé : phrases simples, naturelles pour l'oreille.
- Ton sobre et précis, comme l'original : aucun superlatif creux, rien d'ajouté, rien d'omis.

Textes à traduire (scène par scène) :
${scenes.map((x) => JSON.stringify(x)).join("\n")}
${refus ? `\n${refus}\n` : ""}`;
}
