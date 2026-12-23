// `ms modeles` : fournisseurs du catalogue, ceux dont une clé est trouvée, modèles du niveau choisi ; `ms modeles tester` :
// un appel minuscule pour vérifier la clé et le modèle (lot F2).
import { CATALOGUE, cleDe, modeleDuNiveau, profilDe, variablesCle } from "./fournisseurs";
import { lireConfigFournisseur, testerFournisseur, type OptionsFournisseur } from "./fournisseur";
import { ErreurClaude } from "./types";

type Env = Record<string, string | undefined>;

const profilTexte = (p: { contexte?: number; vision?: boolean; json?: string }) =>
  [p.contexte ? `contexte ${p.contexte}` : "", p.vision === undefined ? "" : p.vision ? "vision" : "sans vision"].filter(Boolean).join(", ");

/** Lignes de `ms modeles` : un fournisseur par ligne, « * » pour le choisi, la clé trouvée (jamais sa valeur), les modèles. */
export function listerModeles(env: Env): string[] {
  const choisi = env.MS_FOURNISSEUR;
  const lignes: string[] = [];
  for (const f of CATALOGUE) {
    const cle = f.local ? "local, sans clé" : cleDe(f, env) ? `clé trouvée (${variablesCle(f).find((v) => env[v])})` : "pas de clé";
    const std = modeleDuNiveau(f, "standard", f.id === choisi ? { standard: env.MS_MODELE_STANDARD } : {});
    const fort = modeleDuNiveau(f, "fort", f.id === choisi ? { fort: env.MS_MODELE_FORT } : {});
    lignes.push(`${f.id === choisi ? "*" : " "} ${f.id.padEnd(10)} ${f.nom.padEnd(26)} ${cle}`);
    if (std || fort) {
      lignes.push(`    standard : ${std ?? "—"}${std ? ` (${profilTexte(profilDe(f, std))})` : ""}`);
      lignes.push(`    fort     : ${fort ?? "—"}${fort ? ` (${profilTexte(profilDe(f, fort))})` : ""}`);
    } else lignes.push(`    modèles à choisir : MS_MODELE_STANDARD, MS_MODELE_FORT${f.id === "openrouter" ? " (profil lu depuis /models)" : ""}`);
  }
  lignes.push("", choisi ? `Fournisseur choisi : ${choisi} (MS_CLAUDE=fournisseur pour s'en servir).` : "Aucun fournisseur choisi : MS_CLAUDE=fournisseur MS_FOURNISSEUR=<id>.");
  return lignes;
}

/** `ms modeles tester` : un appel minuscule, coût affiché. Rend le code de sortie. */
export async function testerConnexion(env: Env, dossier?: string, options: OptionsFournisseur = {}, ecrire: (m: string) => void = console.log): Promise<number> {
  try {
    if (env.MS_CLAUDE === "chatgpt") {
      const { lireConfigChatgpt, jetonDeEnv, testerChatgpt } = await import("./chatgpt");
      const r = await testerChatgpt(lireConfigChatgpt(env), jetonDeEnv(env, options.fetch), options);
      ecrire(`${r.fournisseur}, modèle ${r.modele} : « ${r.texte.trim().slice(0, 80)} » (${r.jetons.entree} jetons en entrée, ${r.jetons.sortie} en sortie, coût : compris dans l'abonnement)`);
      return 0;
    }
    const config = lireConfigFournisseur(dossier, env);
    const f = CATALOGUE.find((x) => x.id === config.id)!;
    const r = await testerFournisseur(config, { cle: cleDe(f, env) ?? null, ...options });
    const cout = r.connu ? `${r.cout.toFixed(6)} $` : "inconnu (pas de prix pour ce modèle)";
    ecrire(`${r.fournisseur}, modèle ${r.modele} : « ${r.texte.trim().slice(0, 80)} » (${r.jetons.entree} jetons en entrée, ${r.jetons.sortie} en sortie, coût ${cout})`);
    return 0;
  } catch (e) {
    ecrire(`échec : ${e instanceof ErreurClaude || e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
