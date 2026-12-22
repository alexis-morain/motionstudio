// Page exemple (suite du premier usage, défaut 2) : `ms film <url> --exemple <url2>` étudie aussi une seconde page,
// par exemple une maquette faite pour un client. Son étude est rangée dans exemple/ (captures, etude.json) et résumée
// dans etude.json › exemple : le storyboard peut poser ses captures, en ne nommant dessus que ce que porte cette page.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Etude, ExempleEtude } from "./etudier";

export const DOSSIER_EXEMPLE = "exemple";

export function ajouterExemple(principale: Etude, exemple: Etude, prefixe = DOSSIER_EXEMPLE): Etude {
  const x: ExempleEtude = {
    url: exemple.url, titre: exemple.titre, description: exemple.description, h1: exemple.h1, h2: exemple.h2,
    paragraphes: exemple.paragraphes, texteSource: exemple.texteSource,
    captures: { desktop: `${prefixe}/captures/desktop.png`, mobile: `${prefixe}/captures/mobile.png` },
  };
  return { ...principale, exemple: x };
}

// Étude de la page exemple dans un processus à part (comme l'étude principale), puis résumé dans etude.json.
export async function etudierExemple(url: string, dossier: string): Promise<Etude> {
  const { etudierAPart } = await import("./a-part");
  const exemple = await etudierAPart(url, join(dossier, DOSSIER_EXEMPLE));
  const principale = JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8")) as Etude;
  const e = ajouterExemple(principale, exemple);
  writeFileSync(join(dossier, "etude.json"), JSON.stringify(e, null, 2));
  console.log(`  exemple : ${exemple.titre} (${url}), captures dans ${DOSSIER_EXEMPLE}/captures/`);
  return e;
}
