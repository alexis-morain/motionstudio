// Télécharge les pistes du catalogue (musiques/musiques.json) qui manquent dans musiques/. bun scripts/musiques.ts
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DOSSIER_MUSIQUES, lireMusiques } from "../src/musiques";

for (const [nom, m] of Object.entries(lireMusiques())) {
  const f = join(DOSSIER_MUSIQUES, m.fichier);
  if (existsSync(f)) continue;
  if (!m.source) { console.log(`${nom} : pas de source, fichier ${m.fichier} à déposer à la main`); continue; }
  const r = await fetch(m.source);
  if (!r.ok) throw new Error(`${m.titre} : ${r.status}`);
  writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  console.log(`${m.fichier} téléchargé`);
}
