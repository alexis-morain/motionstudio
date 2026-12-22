// Police d'un film, partie légère (finitions web) : police du site (@font-face), sinon Google Fonts, sinon Figtree,
// fichiers écrits dans polices/. Partagée par l'étude (Mac, Worker) et la charte du sujet du studio web (page).
import type { DA } from "../film/schema";

export const GENERIQUES = /^(serif|sans-serif|monospace|system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif|ui-serif|arial|helvetica|helvetica neue|times|times new roman|georgia|verdana|segoe ui|roboto|inter|geist)$/i;
// Extension d'une adresse (« .woff2 »), sans node:path.
export const extension = (url: string) => (new URL(url).pathname.match(/\.[A-Za-z0-9]+$/)?.[0] ?? "");

export type OutilsPolice = {
  lire(url: string): Promise<Uint8Array>;
  ecrire(chemin: string, octets: Uint8Array): Promise<void>;
  policeRepli(): Promise<Uint8Array>;
};

/** Police du site (@font-face), sinon Google Fonts, sinon Figtree. Fichiers écrits dans polices/. */
export async function policeAvec(famille: string, faces: { poids: string; url: string }[], o: OutilsPolice) {
  const slug = famille.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  if (faces.length && !GENERIQUES.test(famille)) {
    const fichiers = [];
    for (const [i, f] of faces.slice(0, 6).entries()) {
      try {
        const chemin = `polices/${slug}-${i}${extension(f.url) || ".woff2"}`;
        await o.ecrire(chemin, await o.lire(f.url));
        fichiers.push({ poids: f.poids.replace(/normal/, "400").replace(/bold/, "700"), chemin });
      } catch { /* fichier inaccessible : on tente la suite */ }
    }
    if (fichiers.length) return { police: { famille, fichiers } as DA["police"], source: "site" as const };
  }

  if (famille && !GENERIQUES.test(famille)) {
    try {
      const css = new TextDecoder().decode(await o.lire(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(famille)}:wght@400;700;900&display=swap`));
      const blocs = [...css.matchAll(/\/\* latin \*\/\s*@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
      const fichiers = [];
      const vus = new Set<string>();
      for (const b of blocs) {
        const url = b.match(/url\((https[^)]+)\)/)?.[1];
        const poids = b.match(/font-weight:\s*(\d+)/)?.[1] ?? "400";
        if (!url || vus.has(url)) continue;
        vus.add(url);
        const chemin = `polices/${slug}-${poids}.woff2`;
        await o.ecrire(chemin, await o.lire(url));
        fichiers.push({ poids: vus.size === 1 && blocs.length > 1 && blocs.every((x) => x.includes(url)) ? "400 900" : poids, chemin });
      }
      if (fichiers.length) return { police: { famille, fichiers } as DA["police"], source: "google" as const };
    } catch { /* pas une police Google */ }
  }

  await o.ecrire("polices/figtree-variable.woff2", await o.policeRepli());
  return { police: { famille: "Figtree", fichiers: [{ poids: "300 900", chemin: "polices/figtree-variable.woff2" }] } as DA["police"], source: "repli" as const };
}
