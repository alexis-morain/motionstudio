// Télécharge les pistes du catalogue (musiques/musiques.json) qui manquent dans musiques/. bun scripts/musiques.ts
// Une ligne de progression par piste (n/total, Mo, pourcentage quand le serveur donne la taille).
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DOSSIER_MUSIQUES, lireMusiques } from "../src/musiques";

const mo = (o: number) => (o / 1e6).toFixed(1).replace(".", ",");
const aFaire = Object.entries(lireMusiques()).filter(([, m]) => !existsSync(join(DOSSIER_MUSIQUES, m.fichier)));
if (!aFaire.length) console.log("toutes les pistes sont déjà là");

let n = 0;
for (const [nom, m] of aFaire) {
  n++;
  const f = join(DOSSIER_MUSIQUES, m.fichier);
  if (!m.source) { console.log(`${nom} : pas de source, fichier ${m.fichier} à déposer à la main`); continue; }
  const r = await fetch(m.source);
  if (!r.ok || !r.body) throw new Error(`${m.titre} : ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const morceaux: Uint8Array[] = [];
  let recu = 0;
  const entete = `piste ${n}/${aFaire.length} ${m.fichier}`;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    morceaux.push(c);
    recu += c.length;
    const progres = total ? `${mo(recu)} / ${mo(total)} Mo (${Math.round((recu / total) * 100)} %)` : `${mo(recu)} Mo`;
    if (process.stdout.isTTY) process.stdout.write(`\r${entete} : ${progres}   `);
  }
  writeFileSync(f, Buffer.concat(morceaux));
  // Sans terminal (journal, tube) : une seule ligne par piste, pas de retour chariot.
  console.log(`${process.stdout.isTTY ? "\r" : ""}${entete} : ${mo(recu)} Mo téléchargés${" ".repeat(20)}`);
}
