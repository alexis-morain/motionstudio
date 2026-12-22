// Choix des mots-clés à animer et des inserts d'écran d'une prise face caméra, à partir des mots (temps de SORTIE).
import type { Mot } from "../voix/recaler";

export type RepereFacecam = { t: number; mot: string; type: "mot-cle" | "insert" };

const norm = (m: string) => m.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Mots qui désignent une action ou une page : c'est là qu'un insert d'écran a du sens.
const DECLENCHEURS = new Set([
  "ici", "cliquez", "clique", "cliquer", "clic", "tableau", "ecran", "page", "bouton", "menu", "onglet", "interface",
  "regardez", "voyez", "dashboard", "formulaire", "fenetre", "parametres", "site", "application", "appli", "outil", "logiciel",
]);
const VIDES = new Set([
  "dans", "avec", "pour", "cette", "cela", "mais", "donc", "alors", "comme", "sont", "etre", "avoir", "faire", "plus", "tout", "tous",
  "nous", "vous", "elle", "elles", "ils", "leur", "leurs", "notre", "votre", "sans", "sous", "chez", "aussi", "tres", "bien", "quand",
]);

export type OptionsRepere = { brief?: string; ecartMotsCles?: number; ecartInserts?: number };

const finDePhrase = (m: Mot) => /[.!?…]["»)]?$/.test(m.texte.trim());

// Score d'un mot comme mot-clé : nombre 3, mot du brief 2, nom propre (majuscule hors début de phrase) 2 ; 0 = pas candidat.
function scoreMotCle(m: Mot, precedent: Mot | undefined, briefMots: Set<string>): number {
  const texte = m.texte.replace(/^[«"(]+/, "");
  const nm = norm(texte);
  if (!nm) return 0;
  let s = 0;
  if (/\d/.test(texte)) s += 3;
  if (nm.length >= 4 && !VIDES.has(nm) && briefMots.has(nm)) s += 2;
  const debutPhrase = !precedent || finDePhrase(precedent);
  if (!debutPhrase && /^\p{Lu}/u.test(texte) && nm.length >= 2) s += 2;
  return s;
}

// Choix glouton par score décroissant : un mot-clé tous les `ecart` secondes au plus (4 s par défaut).
function espacer<T extends { t: number; score: number }>(candidats: T[], ecart: number): T[] {
  const pris: T[] = [];
  for (const c of [...candidats].sort((a, b) => b.score - a.score || a.t - b.t)) {
    if (pris.every((p) => Math.abs(p.t - c.t) >= ecart)) pris.push(c);
  }
  return pris.sort((a, b) => a.t - b.t);
}

export function choisirReperes(mots: Mot[], opt: OptionsRepere = {}): RepereFacecam[] {
  const briefMots = new Set((opt.brief ?? "").split(/\s+/).map(norm).filter((x) => x.length >= 4));
  const motsCles = espacer(
    mots
      .map((m, i) => ({ t: m.debut, mot: m.texte.replace(/[.,;:!?…«»"()]+/g, ""), score: scoreMotCle(m, mots[i - 1], briefMots) }))
      .filter((c) => c.score > 0),
    opt.ecartMotsCles ?? 4,
  );
  const utilises = new Set(motsCles.map((c) => c.t));
  const inserts = espacer(
    mots
      .filter((m) => DECLENCHEURS.has(norm(m.texte)) && !utilises.has(m.debut))
      .map((m) => ({ t: m.debut, mot: m.texte.replace(/[.,;:!?…«»"()]+/g, ""), score: 1 })),
    opt.ecartInserts ?? 5,
  );
  return [
    ...motsCles.map((c) => ({ t: c.t, mot: c.mot, type: "mot-cle" as const })),
    ...inserts.map((c) => ({ t: c.t, mot: c.mot, type: "insert" as const })),
  ].sort((a, b) => a.t - b.t);
}
