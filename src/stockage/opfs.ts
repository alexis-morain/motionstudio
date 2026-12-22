// Stockage dans le navigateur (studio web, lot W3, décision W-3) : Origin Private File System, un dossier par projet
// sous `projets/`, comme sur le disque. Chrome, Edge, Safari (navigator.storage.getDirectory). Safari peut effacer ces
// données après 7 jours sans visite : la sauvegarde R2 (sauvegarde.ts) les rend.
import { NOM_PROJET, verifierChemin, verifierProjet, versBlob, type InfoFichier, type Stockage } from "./stockage";

type Dossier = FileSystemDirectoryHandle;
const absent = (e: unknown) => (e as DOMException)?.name === "NotFoundError" || (e as DOMException)?.name === "TypeMismatchError";

export function stockageOpfs(racineNom = "projets"): Stockage {
  const racine = async (): Promise<Dossier> => (await navigator.storage.getDirectory()).getDirectoryHandle(racineNom, { create: true });
  async function dossier(segments: string[], creer: boolean): Promise<Dossier | null> {
    let d = await racine();
    for (const s of segments) {
      try { d = await d.getDirectoryHandle(s, { create: creer }); } catch (e) { if (absent(e)) return null; throw e; }
    }
    return d;
  }
  const decouper = (p: string, c: string) => { const s = [verifierProjet(p), ...verifierChemin(c).split("/")]; return { dossiers: s.slice(0, -1), nom: s.at(-1)! }; };
  async function* parcourir(d: Dossier, prefixe: string): AsyncGenerator<InfoFichier> {
    for await (const [nom, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (h.kind === "file") {
        // Un fichier retiré entre le parcours et sa lecture (la marque de travail, effacée à la fin d'un travail pendant
        // que la page relit le projet) n'est plus là : on passe, on ne fait pas échouer toute la liste (lot W9).
        let f: File;
        try { f = await (h as FileSystemFileHandle).getFile(); } catch (e) { if (absent(e)) continue; throw e; }
        yield { chemin: prefixe + nom, taille: f.size, modifie: f.lastModified };
      }
      else yield* parcourir(h as Dossier, `${prefixe}${nom}/`);
    }
  }
  return {
    async projets() {
      const r: string[] = [];
      for await (const [nom, h] of ((await racine()) as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) if (h.kind === "directory" && NOM_PROJET.test(nom)) r.push(nom);
      return r.sort();
    },
    async lister(p) {
      const d = await dossier([verifierProjet(p)], false);
      if (!d) return [];
      const r: InfoFichier[] = [];
      for await (const f of parcourir(d, "")) r.push(f);
      return r.sort((a, b) => a.chemin.localeCompare(b.chemin));
    },
    async lire(p, c) {
      const { dossiers, nom } = decouper(p, c);
      const d = await dossier(dossiers, false);
      if (!d) return null;
      try { return await (await d.getFileHandle(nom)).getFile(); } catch (e) { if (absent(e)) return null; throw e; }
    },
    async ecrire(p, c, donnees) {
      const { dossiers, nom } = decouper(p, c);
      const d = (await dossier(dossiers, true))!;
      const h = await d.getFileHandle(nom, { create: true });
      // createWritable : Chrome, Edge, Safari 26 et plus (Safari plus ancien : poignée synchrone dans un Worker).
      const w = await h.createWritable();
      await w.write(versBlob(donnees));
      await w.close();
    },
    async supprimer(p, c) {
      if (c === undefined) {
        try { await (await racine()).removeEntry(verifierProjet(p), { recursive: true }); } catch (e) { if (!absent(e)) throw e; }
        return;
      }
      const { dossiers, nom } = decouper(p, c);
      const d = await dossier(dossiers, false);
      if (!d) return;
      try { await d.removeEntry(nom); } catch (e) { if (!absent(e)) throw e; }
    },
  };
}
