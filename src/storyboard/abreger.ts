// Étiquettes de graphique trop longues (suite du premier usage : « Intelligence Artificielle », 25 caractères, a fait
// refuser deux storyboards). Abréviation sûre, dans l'ordre : sigles d'usage, « et » en « & », puis le mot le plus
// long coupé avant une voyelle avec un point (« Communication » → « Comm. »). Jamais un chiffre ni un mot qui en
// porte ; sans solution, l'étiquette reste telle quelle et la validation la refuse comme avant.
const SIGLES: [RegExp, string][] = [
  [/\bintelligence artificielle\b/giu, "IA"],
  [/\bressources humaines\b/giu, "RH"],
];
const VOYELLE = /[aeiouyàâäéèêëîïôöùûü]/i;
const LETTRES = /^\p{L}+$/u;

// Plus longue abréviation du mot (au moins 4 lettres, coupée juste avant une voyelle) qui gagne `aGagner` caractères ;
// à défaut, la plus courte. null si le mot ne s'abrège pas.
function abregerMot(mot: string, aGagner: number): string | null {
  const coupes: number[] = [];
  for (let k = 4; k <= mot.length - 2; k++) if (!VOYELLE.test(mot[k - 1]) && VOYELLE.test(mot[k])) coupes.push(k);
  if (!coupes.length) return null;
  const suffisante = coupes.filter((k) => mot.length - (k + 1) >= aGagner).at(-1);
  return `${mot.slice(0, suffisante ?? coupes[0])}.`;
}

export function abregerEtiquette(texte: string, max: number): string {
  let t = texte.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  for (const [motif, sigle] of SIGLES) t = t.replace(motif, sigle);
  if (t.length > max) t = t.replace(/ et /g, " & ");
  const deja = new Set<number>();
  while (t.length > max) {
    const mots = t.split(" ");
    const i = mots.map((m, k) => ({ m, k })).filter(({ m, k }) => !deja.has(k) && LETTRES.test(m) && m.length >= 7)
      .sort((a, b) => b.m.length - a.m.length)[0]?.k;
    if (i === undefined) return texte;
    deja.add(i);
    const court = abregerMot(mots[i], t.length - max);
    if (court) mots[i] = court;
    t = mots.join(" ");
  }
  return t;
}
