// Pose les modèles des voix gratuites Piper (lot 0.6) dans R2, au déploiement : une commande `wrangler r2 object put`
// par fichier du manifeste (src/voix/modeles-piper.json), clé `voix/<fichier>`, après contrôle local de la taille et
// du SHA-256. Par défaut : SIMULATION (liste les commandes, ne téléverse rien). Rien n'est posé sans --executer.
//   bun service/scripts/poser-modeles-voix.ts                        simulation : contrôle des fichiers et commandes prévues
//   bun service/scripts/poser-modeles-voix.ts --executer --local     pose dans le R2 simulé de `wrangler dev`
//   bun service/scripts/poser-modeles-voix.ts --executer --distant   pose dans le bucket déployé (après `wrangler r2 bucket create motion-studio-voix`)
// Options : --dossier <chemin> (défaut modeles-voix/ à la racine), --bucket <nom> (défaut motion-studio-voix).
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { empreinteSha256, MODELES_PIPER, type FichierModele } from "../../src/voix/piper-modeles";
import { cleVoixModele } from "../src/voix-modeles";

export type PlanDepot = { fichier: string; cle: string; commande: string[] };

/** Contrôle chaque fichier du dossier (présent, taille, SHA-256) et rend les commandes à lancer ; erreurs sinon. */
export async function planifierDepot(dossier: string, bucket: string, cible: "--local" | "--remote", lire: (chemin: string) => Uint8Array | null = (c) => (existsSync(c) ? new Uint8Array(readFileSync(c)) : null)): Promise<{ plan: PlanDepot[]; erreurs: string[] }> {
  const plan: PlanDepot[] = [];
  const erreurs: string[] = [];
  const fichiers: FichierModele[] = Object.values(MODELES_PIPER).flatMap((m) => m.fichiers);
  for (const f of fichiers) {
    const chemin = join(dossier, f.nom);
    const octets = lire(chemin);
    if (!octets) { erreurs.push(`${f.nom} : absent de ${dossier}`); continue; }
    if (octets.byteLength !== f.octets) { erreurs.push(`${f.nom} : ${octets.byteLength} octets au lieu de ${f.octets}`); continue; }
    if ((await empreinteSha256(octets)) !== f.sha256) { erreurs.push(`${f.nom} : SHA-256 différent du manifeste`); continue; }
    const cle = cleVoixModele(f.nom);
    plan.push({ fichier: f.nom, cle, commande: ["wrangler", "r2", "object", "put", `${bucket}/${cle}`, "--file", chemin, "--content-type", f.nom.endsWith(".json") ? "application/json" : "application/octet-stream", cible] });
  }
  return { plan, erreurs };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const option = (n: string, defaut: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : defaut; };
  const executer = args.includes("--executer");
  const local = args.includes("--local");
  const distant = args.includes("--distant");
  if (executer && local === distant) throw new Error("avec --executer, choisir --local (R2 simulé de wrangler dev) ou --distant (bucket déployé)");
  const dossier = resolve(option("dossier", join(import.meta.dir, "../../modeles-voix")));
  const { plan, erreurs } = await planifierDepot(dossier, option("bucket", "motion-studio-voix"), distant ? "--remote" : "--local");
  if (erreurs.length) { console.error(erreurs.join("\n")); process.exit(1); }
  for (const p of plan) {
    console.log(`${executer ? "pose" : "(simulation)"} ${p.cle}\n  ${p.commande.join(" ")}`);
    if (!executer) continue;
    const r = Bun.spawnSync([join(import.meta.dir, "../node_modules/.bin/wrangler"), ...p.commande.slice(1)], { cwd: join(import.meta.dir, ".."), stdout: "inherit", stderr: "inherit" });
    if (r.exitCode !== 0) throw new Error(`échec de la pose de ${p.fichier}`);
  }
  if (!executer) console.log("\nSimulation : rien n'a été téléversé. Relancer avec --executer --local ou --executer --distant.");
}
