// Mode lot : un fichier, une ligne par film « url ; nom ; brief » (nom et brief facultatifs).
export type LigneLot = { url: string; nom: string; brief: string };
export type ResultatLot = {
  nom: string; url: string; statut: "ok" | "échec"; duree: number | null; secondes: number; fichier: string; erreur: string;
};

export function nomDepuisUrl(url: string): string {
  const u = new URL(url);
  return `${u.hostname.replace(/^www\./, "")}${u.pathname}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function lireLot(texte: string): LigneLot[] {
  const lignes: LigneLot[] = [];
  const vus = new Map<string, number>();
  texte.split("\n").forEach((brut, i) => {
    const l = brut.trim();
    if (!l || l.startsWith("#")) return;
    const [url, nom = "", ...brief] = l.split(";").map((x) => x.trim());
    if (!/^https?:\/\//.test(url)) throw new Error(`ligne ${i + 1} : « ${url} » n'est pas une URL (http ou https)`);
    let n = nom || nomDepuisUrl(url);
    const k = (vus.get(n) ?? 0) + 1;
    vus.set(n, k);
    if (k > 1) n = `${n}-${k}`;
    lignes.push({ url, nom: n, brief: brief.join(";").trim() });
  });
  return lignes;
}

const champ = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function rapportCsv(r: ResultatLot[]): string {
  return [
    "nom;url;statut;duree_film_s;temps_s;fichier;erreur",
    ...r.map((x) => [x.nom, x.url, x.statut, x.duree, x.secondes, x.fichier, x.erreur].map(champ).join(";")),
  ].join("\n");
}
