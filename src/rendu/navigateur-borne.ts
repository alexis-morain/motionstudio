// Bornes du navigateur du rendu web piloté (src/rendu/rendre-web.ts). Vu le 9/12 en série de 20 à 40 rendus à la suite
// (et en série de tests complète) : un Chrome sans tête parfois muet, page de rendu chargée mais jamais prête, ou
// lancement qui échoue, puis une fermeture qui ne rend pas la main ; sans borne, le rendu attendait sans fin. Pur.

const secondes = (ms: number) => String(ms / 1000).replace(".", ",");

/** La promesse, ou une erreur « <quoi> : pas de réponse en N s » au bout de `ms`. */
export function avecDelai<T>(p: Promise<T>, ms: number, quoi: string): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<never>((_, rej) => { minuteur = setTimeout(() => rej(new Error(`${quoi} : pas de réponse en ${secondes(ms)} s`)), ms); });
  return Promise.race([p, delai]).finally(() => clearTimeout(minuteur));
}

/** Fermeture du navigateur bornée : au-delà de `ms` (ou en cas d'échec), son processus est tué. */
export async function fermerBorne(n: { fermer: () => Promise<unknown>; tuer: () => Promise<unknown> }, ms = 10_000): Promise<"fermé" | "tué"> {
  try {
    await avecDelai(n.fermer(), ms, "fermeture du navigateur");
    return "fermé";
  } catch {
    await n.tuer().catch(() => {});
    return "tué";
  }
}

/** Ouverture de la page de rendu (avant tout rendu) : un second essai, avec un navigateur neuf, si la première échoue. */
export async function ouvrirAvecReprise<T>(ouvrir: () => Promise<T>, noter: (raison: string) => void): Promise<T> {
  try {
    return await ouvrir();
  } catch (e) {
    const premiere = String((e as Error)?.message ?? e).split("\n")[0].slice(0, 300);
    noter(premiere);
    try {
      return await ouvrir();
    } catch (e2) {
      throw new Error(`page de rendu impossible à ouvrir (2 essais) : ${premiere} ; ${String((e2 as Error)?.message ?? e2).split("\n")[0].slice(0, 300)}`);
    }
  }
}

/**
 * Commande qui tue le navigateur marqué `--ms-rendu=<uuid>` sur sa ligne de commande : pkill (Mac, Linux), PowerShell
 * sous Windows (Win32_Process, wmic n'étant plus livré). Seule une marque de cette forme est acceptée.
 */
export function commandeTuer(marque: string, plateforme: string = process.platform): string[] {
  if (!/^--ms-rendu=[0-9a-f-]{36}$/.test(marque)) throw new Error(`marque de navigateur inattendue : ${marque.slice(0, 60)}`);
  if (plateforme === "win32") {
    return ["powershell", "-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${marque}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`];
  }
  return ["pkill", "-9", "-f", "--", marque];
}
