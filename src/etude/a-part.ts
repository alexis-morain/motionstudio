// Étude d'un site dans un processus à part. Playwright et un fetch de Bun dans le même processus empêchent ensuite
// l'assemblage Remotion de finir (webpack arrêté à 54 %, vu le 8/12 sur alexis.morain.fr) ; Bun, sans rien d'autre
// à attendre, sortait en code 0 juste après l'étude. Le résumé de l'enfant repasse par console.log : le serveur MCP,
// dont stdout porte le protocole, le redirige vers stderr.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Etude } from "./etudier";
import { commandeMoteur, RACINE } from "../chemins";


export async function etudierAPart(url: string, dossier: string): Promise<Etude> {
  console.log(`étude de ${url}…`);
  const p = Bun.spawn([...commandeMoteur(process.env, RACINE), "etudier", url, dossier], { stdout: "pipe", stderr: "pipe" });
  // Lignes de l'enfant relayées au fil de l'eau (progression de l'étude), pas à la fin.
  const relayer = async () => {
    const decodeur = new TextDecoder();
    let reste = "";
    for await (const morceau of p.stdout as unknown as AsyncIterable<Uint8Array>) {
      reste += decodeur.decode(morceau, { stream: true });
      const lignes = reste.split("\n");
      reste = lignes.pop() ?? "";
      for (const l of lignes) if (l.trim()) console.log(l);
    }
    if (reste.trim()) console.log(reste);
  };
  const [, erreurs] = await Promise.all([relayer(), new Response(p.stderr).text()]);
  if ((await p.exited) !== 0) {
    const message = erreurs.replace(/^\s*erreur\s*:\s*/m, "").trim();
    throw new Error(`étude impossible : ${message || `code ${p.exitCode}`}`);
  }
  return JSON.parse(readFileSync(join(dossier, "etude.json"), "utf8"));
}
