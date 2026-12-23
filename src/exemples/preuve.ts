// Preuve d'un film d'exemple (23/12), partie pure : ce que le moteur a fait, en combien de temps, en combien d'essais et
// pour combien, relevé pendant la fabrication (scripts/exemple.ts). Lue par la galerie du studio et le site.
import type { Couts } from "../couts-commun";

// Images par seconde du moteur (src/film/schema.ts), recopié ici pour que le site importe ce fichier sans le schéma.
export const FPS_FILM = 30;

export type FormatFilm = "16:9" | "4:5" | "1:1" | "9:16";
export type SourceExemple = { type: "site"; url: string } | { type: "brief"; fictive: boolean };
export type EtapeJournal = { etape: string; commande: string; debut: string; secondes: number; code: number };
export type Essais = { storyboard: number; libre: number; retouches: number; appels: number };

export type Preuve = {
  slug: string; titre: string; modele: string; format: FormatFilm; source: SourceExemple;
  date: string;
  commandes: string[];
  etapes: EtapeJournal[];
  totalSecondes: number;
  essais: Essais;
  /** Dépense réelle : fournisseurs payés à l'appel (clé API). Par abonnement (Claude Code ; « claude -p » dans les films d'avant le 23/12) : 0. */
  coutReel: number;
  /** Ce qu'auraient coûté les mêmes appels au prix de l'API, d'après couts.json (USD). */
  coutEquivalentApi: number;
  fournisseurs: string[];
  dureeFilm: number;
  secondesDeCalcul: number | null;
  retouches: string[];
  statut: "brut" | "retouche";
  fonctions: string[];
  lint: string[];
};

export type EntreePreuve = {
  slug: string; titre: string; modele: string; format: FormatFilm; source: SourceExemple;
  journal: EtapeJournal[]; couts: Couts; rendu: { images: number; secondesDeCalcul?: number; secondes?: string | number };
  retouches: string[]; fonctions: string[]; lint: string[];
};

const ABONNEMENT = /claude -p|Claude Code|MCP|appel fourni/i;

export function essaisDepuisCouts(c: Couts): Essais {
  const claude = c.postes.filter((p) => p.poste === "claude");
  const max = (re: RegExp) => claude.reduce((m, p) => { const r = re.exec(p.quoi); return r ? Math.max(m, Number(r[1])) : m; }, 0);
  return {
    storyboard: max(/^storyboard \(essai (\d+)\)/),
    libre: claude.filter((p) => /^scène libre \d+, écriture/.test(p.quoi)).length,
    retouches: claude.filter((p) => /^retouche de la scène/.test(p.quoi)).length,
    appels: claude.length,
  };
}

export function construirePreuve(e: EntreePreuve): Preuve {
  const claude = e.couts.postes.filter((p) => p.poste === "claude");
  const reel = e.couts.postes.filter((p) => !ABONNEMENT.test(p.fournisseur)).reduce((s, p) => s + p.cout, 0);
  const calcul = e.rendu.secondesDeCalcul ?? (e.rendu.secondes !== undefined ? Number(e.rendu.secondes) : null);
  return {
    slug: e.slug, titre: e.titre, modele: e.modele, format: e.format, source: e.source,
    date: e.journal[0]?.debut.slice(0, 10) ?? "",
    commandes: e.journal.map((j) => j.commande),
    etapes: e.journal,
    totalSecondes: e.journal.reduce((s, j) => s + j.secondes, 0),
    essais: essaisDepuisCouts(e.couts),
    coutReel: Math.round(reel * 1e4) / 1e4,
    coutEquivalentApi: Math.round(claude.reduce((s, p) => s + p.cout, 0) * 1e4) / 1e4,
    fournisseurs: [...new Set(e.couts.postes.map((p) => p.fournisseur))],
    dureeFilm: Math.round((e.rendu.images / FPS_FILM) * 10) / 10,
    secondesDeCalcul: calcul !== null && Number.isFinite(calcul) ? calcul : null,
    retouches: e.retouches,
    statut: e.retouches.length ? "retouche" : "brut",
    fonctions: e.fonctions,
    lint: e.lint,
  };
}

export function dureeLisible(s: number, langue: "fr" | "en"): string {
  const t = Math.round(s);
  if (t < 60) return `${t} s`;
  const m = Math.floor(t / 60), r = t % 60;
  if (!r) return `${m} min`;
  return langue === "en" ? `${m} min ${r} s` : `${m} min ${String(r).padStart(2, "0")}`;
}

export function phrasePreuve(p: Pick<Preuve, "totalSecondes" | "essais" | "retouches">, langue: "fr" | "en"): string {
  const essais = Math.max(1, p.essais.storyboard);
  const n = p.retouches.length;
  if (langue === "en") {
    return `Made in ${dureeLisible(p.totalSecondes, "en")}, ${essais} attempt${essais > 1 ? "s" : ""}, ${n ? `${n} edit${n > 1 ? "s" : ""}` : "no edits"}`;
  }
  return `Fait en ${dureeLisible(p.totalSecondes, "fr")}, ${essais} essai${essais > 1 ? "s" : ""}, ${n ? `${n} retouche${n > 1 ? "s" : ""}` : "sans retouche"}`;
}

/** Gabarit réutilisable d'un exemple : de quoi pré-remplir Nouveau film, jamais le storyboard du film d'origine. */
export type Gabarit = {
  modele: string; format: FormatFilm; duree: number | "auto"; source: "site" | "brief"; voix?: string; brief: string;
  briefGuide: { histoire: string; rythme: string; look: string; fin: string };
};

export function lienCreer(g: Gabarit): string {
  const p = new URLSearchParams({ modele: g.modele, format: g.format, duree: String(g.duree), source: g.source });
  if (g.voix) p.set("voix", g.voix);
  if (g.brief) p.set("brief", g.brief);
  for (const [k, v] of Object.entries(g.briefGuide)) if (v.trim()) p.set(k, v);
  return `#/nouveau?${p.toString()}`;
}
