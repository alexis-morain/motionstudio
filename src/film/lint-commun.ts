// Contrôle de mise en page, partie pure (lot des finitions web) : lignes « MS_LINT: » de la sonde (src/film/lint.tsx)
// rassemblées par scène, défauts en clair, empreinte du film contrôlé. Partagé par le moteur du Mac (src/rendu/lint.ts)
// et le studio web (cadre de rendu isolé, OPFS). Aucun accès disque ni Bun.
import { decrireDefaut, estAvis, PREFIXE_LINT, type Defaut } from "./mise-en-page";
import { lireLigneLint, type LigneLint } from "./lint-lecture";
export { DEFAUTS_MAX, lireDefaut, lireLigneLint, type LigneLint } from "./lint-lecture";

export type LintScene = { scene: number; image: number; defauts: Defaut[]; erreur?: string };

// Lignes de console → un résultat par scène, dans l'ordre des scènes, défauts de toutes ses images réunis sans
// doublon ; une image sans ligne n'a pas été contrôlée. `image` : la dernière image contrôlée de la scène.
export function rassemblerLint(lignes: string[], images: number[][]): LintScene[] {
  return rassemblerMesures(lireLignesLint(lignes), images);
}

/** Lignes « MS_LINT: » de la console, lues et validées ; le reste est ignoré. */
export function lireLignesLint(lignes: string[]): LigneLint[] {
  const sortie: LigneLint[] = [];
  for (const l of lignes) {
    const i = l.indexOf(PREFIXE_LINT);
    if (i < 0) continue;
    try {
      const m = lireLigneLint(JSON.parse(l.slice(i + PREFIXE_LINT.length)));
      if (m) sortie.push(m);
    } catch { /* ligne tronquée : l'image restera « non contrôlée » */ }
  }
  return sortie;
}

export function rassemblerMesures(mesures: LigneLint[], images: number[][]): LintScene[] {
  const parImage = new Map<number, LigneLint>();
  // Doublon pour une image : la première mesure compte (une ligne ajoutée après la sonde ne la remplace pas).
  for (const m of mesures) if (!parImage.has(m.image)) parImage.set(m.image, m);
  return images.map((liste, k) => {
    const vus = new Set<string>();
    const defauts: Defaut[] = [];
    let erreur: string | undefined;
    for (const image of liste) {
      const m = parImage.get(image);
      if (!m) { erreur ??= "image non contrôlée"; continue; }
      if (m.erreur) erreur ??= m.erreur;
      for (const d of m.defauts) { const c = JSON.stringify(d); if (!vus.has(c)) { vus.add(c); defauts.push(d); } }
    }
    return { scene: k + 1, image: liste.at(-1)!, defauts, ...(erreur ? { erreur } : {}) };
  });
}

export const messagesLint = (r: LintScene[]) => r.flatMap((s) => s.defauts.filter((d) => !estAvis(d)).map((d) => decrireDefaut(s.scene, d)));
/** Avis (zones masquées en 9:16) : montrés à part, jamais bloquants. */
export const avisLint = (r: LintScene[]) => [...new Set(r.flatMap((s) => s.defauts.filter(estAvis).map((d) => decrireDefaut(s.scene, d))))];

// ─── Aperçu d'une scène libre ───────────────────────────────────────────────

/** Défauts de l'aperçu d'une scène seule, en clair, avec l'instant et le format (comme src/rendu/apercu.ts). */
export function defautsDApercu(mesures: LigneLint[], cadres: number[], parts: number[], format: string): { defauts: string[]; erreurs: string[] } {
  const defauts: string[] = [];
  const erreurs: string[] = [];
  for (const m of mesures) {
    const i = cadres.indexOf(m.image);
    if (i < 0) continue;
    if (m.erreur) erreurs.push(`contrôle de mise en page impossible : ${m.erreur}`);
    const moment = `à ${Math.round(parts[i] * 100)} % de la scène, en ${format}`;
    for (const d of m.defauts) if (!estAvis(d)) defauts.push(`${decrireDefaut(1, d).replace(/^scène 1 : /, "")} (${moment})`);
  }
  return { defauts: [...new Set(defauts)], erreurs: [...new Set(erreurs)] };
}

// ─── Empreinte du film contrôlé (studio web) ────────────────────────────────

/** Empreinte d'un texte (cyrb53, 53 bits) : le studio web sait si lint.json vaut encore pour le storyboard. */
export function empreinteTexte(t: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const empreinteFilmWeb = (f: unknown) => empreinteTexte(JSON.stringify(f));
