// Fonctions pures des sous-titres (lot W6 : partagées par whisper-cli sur le Mac, whisper dans le navigateur, Workers
// AI et ElevenLabs) : mots du texte connu, alignement, recalage des temps entendus sur le texte écrit. Sans fichier ni
// processus : navigateur, Worker et Bun.
export type Mot = { texte: string; debut: number; fin: number };

// Sans accents, sans ponctuation, en minuscules : la forme comparée pendant l'alignement.
export function normaliser(m: string): string {
  return m.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Mots du texte connu. Un morceau sans lettre ni chiffre (« — », « … ») se colle au mot précédent : il ne se dit pas.
export function motsDuTexte(texte: string): string[] {
  const mots: string[] = [];
  for (const m of texte.split(/\s+/).filter(Boolean)) {
    if (!normaliser(m) && mots.length) mots[mots.length - 1] += ` ${m}`;
    else mots.push(m);
  }
  return mots;
}

function distance(a: string, b: string): number {
  let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const suivante = [i];
    for (let j = 1; j <= b.length; j++) suivante[j] = Math.min(ligne[j] + 1, suivante[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ligne = suivante;
  }
  return ligne[b.length];
}

// Ressemblance de deux mots normalisés, de 0 à 1.
function ressemblance(a: string, b: string): number {
  if (a === b) return 1;
  const n = Math.max(a.length, b.length);
  return n ? 1 - distance(a, b) / n : 1;
}

const ECART = -1;
// Un mot identique vaut beaucoup, un mot proche (mal entendu) un peu, un mot sans rapport coûte autant qu'un trou.
function gain(a: string, b: string): number {
  const r = ressemblance(a, b);
  return r === 1 ? 3 : r >= 0.5 ? 1 : -1;
}

// Apparie les mots connus aux mots de whisper (Needleman-Wunsch) : renvoie, pour chaque mot connu, l'indice du mot whisper ou -1.
export function apparier(connus: string[], entendus: string[]): number[] {
  const n = connus.length;
  const m = entendus.length;
  const s = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) s[i][0] = i * ECART;
  for (let j = 1; j <= m; j++) s[0][j] = j * ECART;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      s[i][j] = Math.max(s[i - 1][j - 1] + gain(connus[i - 1], entendus[j - 1]), s[i - 1][j] + ECART, s[i][j - 1] + ECART);
    }
  }
  const res = new Array<number>(n).fill(-1);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (s[i][j] === s[i - 1][j - 1] + gain(connus[i - 1], entendus[j - 1])) res[--i] = --j;
    else if (s[i][j] === s[i - 1][j] + ECART) i--;
    else j--;
  }
  return res;
}

// Garde exactement les mots du texte connu et leur donne les temps de whisper. Les mots sans équivalent reçoivent
// des temps interpolés entre leurs voisins (au prorata des lettres) ; les temps sont croissants.
// `duree` sert seulement quand whisper n'a rien entendu : les mots se partagent alors la durée.
export function recaler(motsWhisper: Mot[], texteConnu: string, duree?: number): Mot[] {
  const connus = motsDuTexte(texteConnu);
  if (!connus.length) return [];
  const entendus = motsWhisper.filter((m) => normaliser(m.texte));
  const lien = apparier(connus.map(normaliser), entendus.map((m) => normaliser(m.texte)));
  const fin0 = entendus.length ? entendus[entendus.length - 1].fin : (duree ?? 0);
  const debuts = new Array<number>(connus.length);
  const fins = new Array<number>(connus.length);
  lien.forEach((j, i) => {
    if (j >= 0) [debuts[i], fins[i]] = [entendus[j].debut, entendus[j].fin];
  });
  let i = 0;
  while (i < connus.length) {
    if (lien[i] >= 0) { i++; continue; }
    let k = i;
    while (k < connus.length && lien[k] < 0) k++;
    const bas = i > 0 ? fins[i - 1] : 0;
    const haut = k < connus.length ? debuts[k] : Math.max(fin0, bas);
    const poids = connus.slice(i, k).map((c) => Math.max(1, normaliser(c).length));
    const total = poids.reduce((a, b) => a + b, 0);
    let t = bas;
    for (let x = i; x < k; x++) {
      const part = ((haut - bas) * poids[x - i]) / total;
      [debuts[x], fins[x]] = [t, t + part];
      t += part;
    }
    i = k;
  }
  let courant = 0;
  return connus.map((texte, x) => {
    const debut = Math.max(courant, debuts[x]);
    const fin = Math.max(debut, fins[x]);
    courant = fin;
    return { texte, debut: arrondir(debut), fin: arrondir(fin) };
  });
}

const arrondir = (x: number) => Math.round(x * 1000) / 1000;

// Lit le JSON de whisper-cli (-oj, -ml 1 -sow) : un segment par mot, temps en millisecondes ; les marqueurs [_BEG_] et la ponctuation seule sont écartés.
export function lireJsonWhisper(json: { transcription?: { text: string; offsets: { from: number; to: number } }[] }): Mot[] {
  const mots: Mot[] = [];
  for (const s of json.transcription ?? []) {
    const texte = s.text.trim();
    if (!texte || /^\[.*\]$/.test(texte) || !normaliser(texte)) continue;
    mots.push({ texte, debut: s.offsets.from / 1000, fin: s.offsets.to / 1000 });
  }
  return mots;
}

// Arguments de whisper-cli : un mot par segment, JSON. `amorce` : texte qui oriente son vocabulaire (noms de marque :
// sans elle, « SaaS » est entendu « SAS »).
export function argsWhisper(modele: string, wav: string, langue: string, base: string, amorce?: string): string[] {
  return ["-m", modele, "-f", wav, "-l", langue, "-ml", "1", "-sow", "-oj", "-of", base, ...(amorce ? ["--prompt", amorce] : [])];
}
