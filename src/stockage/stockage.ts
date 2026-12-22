// Stockage des projets (lot W3) : un dossier par film, comme sur le disque. Trois réalisations : disque (studio local,
// CLI), OPFS (studio web), mémoire (tests). Le code commun du studio (src/stockage/projets.ts) et la sauvegarde R2
// (src/stockage/sauvegarde.ts) ne connaissent que cette interface. Pur : navigateur et Bun.
export type InfoFichier = { chemin: string; taille: number; modifie: number };
export type Donnees = Blob | Uint8Array | ArrayBuffer | string;

export interface Stockage {
  /** Noms des projets (dossiers de premier niveau), triés. */
  projets(): Promise<string[]>;
  /** Fichiers d'un projet, récursivement, chemins relatifs avec « / » ; [] si le projet n'existe pas. */
  lister(projet: string): Promise<InfoFichier[]>;
  lire(projet: string, chemin: string): Promise<Blob | null>;
  ecrire(projet: string, chemin: string, donnees: Donnees): Promise<void>;
  /** Supprime un fichier, ou tout le projet sans `chemin`. Absent : sans effet. */
  supprimer(projet: string, chemin?: string): Promise<void>;
}

export const NOM_PROJET = /^[a-z0-9][a-z0-9-]{0,79}$/;

// Chemin relatif sûr : segments non vides, ni « . » ni « .. », ni barre oblique inverse, ni deux-points.
export function verifierChemin(chemin: string): string {
  if (!chemin || chemin.length > 300 || chemin.startsWith("/") || /[\\:\0]/.test(chemin) || chemin.split("/").some((s) => s === "" || s === "." || s === ".."))
    throw new Error(`chemin refusé : « ${chemin.slice(0, 80)} »`);
  return chemin;
}
export function verifierProjet(projet: string): string {
  if (!NOM_PROJET.test(projet)) throw new Error(`nom de projet refusé : « ${projet.slice(0, 80)} »`);
  return projet;
}

export const versBlob = (d: Donnees): Blob => (d instanceof Blob ? d : new Blob([d as BlobPart]));

export async function lireTexte(s: Stockage, projet: string, chemin: string): Promise<string | null> {
  return (await s.lire(projet, chemin))?.text() ?? null;
}
export async function lireJson<T = unknown>(s: Stockage, projet: string, chemin: string): Promise<T | null> {
  const t = await lireTexte(s, projet, chemin);
  if (t === null) return null;
  try { return JSON.parse(t) as T; } catch { return null; }
}

// Copie d'un projet (dupliquer, restaurer) : fichier par fichier, filtre facultatif.
export async function copierProjet(de: Stockage, source: string, vers: Stockage, cible: string, garder: (chemin: string) => boolean = () => true) {
  for (const f of await de.lister(source)) {
    if (!garder(f.chemin)) continue;
    const b = await de.lire(source, f.chemin);
    if (b) await vers.ecrire(cible, f.chemin, b);
  }
}

// Mémoire : tests, et tampon avant écriture.
export function stockageMemoire(): Stockage & { fichiers: Map<string, { blob: Blob; modifie: number }> } {
  const fichiers = new Map<string, { blob: Blob; modifie: number }>();
  const cle = (p: string, c: string) => `${verifierProjet(p)}/${verifierChemin(c)}`;
  return {
    fichiers,
    async projets() { return [...new Set([...fichiers.keys()].map((k) => k.split("/")[0]))].sort(); },
    async lister(p) {
      verifierProjet(p);
      return [...fichiers.entries()].filter(([k]) => k.startsWith(`${p}/`)).map(([k, v]) => ({ chemin: k.slice(p.length + 1), taille: v.blob.size, modifie: v.modifie }))
        .sort((a, b) => a.chemin.localeCompare(b.chemin));
    },
    async lire(p, c) { return fichiers.get(cle(p, c))?.blob ?? null; },
    async ecrire(p, c, d) { fichiers.set(cle(p, c), { blob: versBlob(d), modifie: Date.now() }); },
    async supprimer(p, c) {
      if (c !== undefined) { fichiers.delete(cle(p, c)); return; }
      verifierProjet(p);
      for (const k of [...fichiers.keys()]) if (k.startsWith(`${p}/`)) fichiers.delete(k);
    },
  };
}
