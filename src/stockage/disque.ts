// Stockage sur le disque (studio local, CLI) : un dossier par projet sous `racine` (films/). Bun seulement.
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { NOM_PROJET, verifierChemin, verifierProjet, type InfoFichier, type Stockage } from "./stockage";

export function stockageDisque(racine: string): Stockage {
  const base = resolve(racine);
  // Chemin absolu d'un fichier du projet, sans sortir du projet (liens symboliques compris).
  const absolu = (p: string, c?: string) => {
    const d = join(base, verifierProjet(p));
    if (c === undefined) return d;
    const a = resolve(d, verifierChemin(c));
    if (!a.startsWith(d + sep)) throw new Error(`chemin refusé : « ${c} »`);
    return a;
  };
  const dansLeProjet = (p: string, a: string) => existsSync(a) && realpathSync(a).startsWith(realpathSync(join(base, p)) + sep);
  return {
    async projets() {
      if (!existsSync(base)) return [];
      return readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && NOM_PROJET.test(e.name)).map((e) => e.name).sort();
    },
    async lister(p) {
      const d = absolu(p);
      if (!existsSync(d)) return [];
      const sortie: InfoFichier[] = [];
      for (const f of readdirSync(d, { recursive: true }) as string[]) {
        const a = join(d, f);
        const s = statSync(a);
        if (s.isFile()) sortie.push({ chemin: f.split(sep).join("/"), taille: s.size, modifie: s.mtimeMs });
      }
      return sortie.sort((a, b) => a.chemin.localeCompare(b.chemin));
    },
    async lire(p, c) {
      const a = absolu(p, c);
      if (!existsSync(a) || !statSync(a).isFile() || !dansLeProjet(p, a)) return null;
      return Bun.file(a);
    },
    async ecrire(p, c, d) {
      const a = absolu(p, c);
      mkdirSync(dirname(a), { recursive: true });
      if (existsSync(a) && !dansLeProjet(p, a)) throw new Error(`chemin refusé : « ${c} »`);
      writeFileSync(a, d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d instanceof ArrayBuffer ? new Uint8Array(d) : d);
    },
    async supprimer(p, c) {
      const a = absolu(p, c);
      if (existsSync(a)) rmSync(a, { recursive: c === undefined, force: true });
    },
  };
}
