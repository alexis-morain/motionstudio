// Modèles de voix gratuite sur le disque du studio local (app de bureau, lot 0.6) : rangés dans un dossier de
// l'app (comme le modèle whisper), téléchargés au premier besoin depuis nos fichiers (route publique du service),
// taille et SHA-256 vérifiés avant d'être rangés comme avant d'être servis. Un fichier abîmé est retéléchargé.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ErreurVoix } from "./gratuite";
import { urlFichierModele, verifierFichier, type FichierModele } from "./piper-modeles";

/** Chemin du fichier vérifié dans `dossier` ; téléchargé depuis `source` s'il manque ou s'il est abîmé. */
export async function assurerModele(dossier: string, f: FichierModele, source: string | null, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  const chemin = join(dossier, f.nom);
  if (existsSync(chemin)) {
    try { await verifierFichier(readFileSync(chemin), f); return chemin; } catch { rmSync(chemin, { force: true }); }
  }
  if (!source) throw new ErreurVoix(`modèle de voix absent (${f.nom}) et aucune source pour le télécharger : connecte l'app à Internet ou pose-le dans ${dossier}`);
  const r = await fetchImpl(urlFichierModele(source, f.nom));
  if (!r.ok) throw new ErreurVoix(`téléchargement du modèle de voix impossible (${r.status} sur ${f.nom})`);
  const octets = new Uint8Array(await r.arrayBuffer());
  await verifierFichier(octets, f);
  mkdirSync(dossier, { recursive: true });
  const temp = `${chemin}.part`;
  writeFileSync(temp, octets);
  renameSync(temp, chemin);
  return chemin;
}
