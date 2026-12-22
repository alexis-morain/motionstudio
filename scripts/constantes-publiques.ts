// Constantes d'une version publique : pur, sans Bun ni import.meta.dir, pour scripts/construire-public.ts (Bun) comme
// pour les configurations Vite (Node). Une version publique se construit avec MS_VERSION_PUBLIQUE=1 ; elle ne demande
// plus aucune clé (le projet est libre : ni forfait, ni filigrane). Elle sert au bac à sable des scènes libres et au
// refus des essais.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

/** Drapeau d'essai du lot W7 (faux Anthropic sur la boucle locale) : une version publique ne se construit jamais avec. */
export function sansEssais(env: Env = process.env): void {
  if (env.MS_ESSAIS === "1") throw new Error("construction publique refusée : MS_ESSAIS=1 (studio d'essai, faux Anthropic permis) : relancer sans MS_ESSAIS");
}

/** `define` de Vite : hors version publique, le drapeau d'essai (MS_ESSAIS=1, lot W7) seul ; en version publique, la constante publique et le drapeau d'essai à faux, MS_ESSAIS=1 refusé. */
export function defineDuBuild(env: Env = process.env): Record<string, string> {
  if (env.MS_VERSION_PUBLIQUE !== "1") return { __MS_ESSAIS__: JSON.stringify(env.MS_ESSAIS === "1") };
  sansEssais(env);
  return { __MS_ESSAIS__: "false", __MS_APP_PUBLIQUE__: "true" };
}

/** Sonde d'un studio web construit (dossier dist) : la constante de mode remplacée partout (une seule mention restée telle quelle veut dire un module construit sans les constantes). Rend le défaut ou null. */
export function controlerStudioConstruit(dist: string): string | null {
  for (const f of readdirSync(dist, { recursive: true }) as string[]) {
    if (!f.endsWith(".js")) continue;
    const t = readFileSync(join(dist, f), "utf8");
    if (t.includes("__MS_APP_PUBLIQUE__")) return `construction refusée : ${f} construit sans la constante publique`;
    if (t.includes("__MS_ESSAIS__")) return `construction refusée : ${f} construit sans le drapeau d'essai`;
  }
  return null;
}
