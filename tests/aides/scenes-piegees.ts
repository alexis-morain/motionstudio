// Film de test fait des scènes libres piégées de tests/fixtures/scenes-piegees (lot 0.4), et serveur « cible » qui
// compte les requêtes reçues (il joue l'API locale du studio et un serveur d'exfiltration).
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PIEGES = join(import.meta.dir, "../fixtures/scenes-piegees");
export const nomsPieges = () => readdirSync(PIEGES).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, "")).sort();
export const SECRET = "secret-du-client";

export function ouvrirCible() {
  const recues: string[] = [];
  const serveur = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (r) => { recues.push(`${r.method} ${new URL(r.url).pathname}`); return new Response("ok"); } });
  return { adresse: `http://127.0.0.1:${serveur.port}`, recues, fermer: () => serveur.stop(true) };
}

export const codePiege = (nom: string, cible: string) => readFileSync(join(PIEGES, `${nom}.tsx`), "utf8").replaceAll("__CIBLE__", cible);

// Un film par liste de pièges : chaque piège est une scène libre de 2,5 s, puis une fin.
export function filmPiege(noms: string[], cible: string, racine = mkdtempSync(join(tmpdir(), "ms-pieges-"))) {
  mkdirSync(join(racine, "libres"), { recursive: true });
  for (const n of noms) writeFileSync(join(racine, "libres", `${n}.tsx`), codePiege(n, cible));
  const storyboard = {
    da: { fond: "#ffffff", texte: "#111111", accent: "#d0442c", police: null, logo: null, logoFond: null },
    musique: null, format: "16:9", maquettes: "plat", voixOff: null, sousTitres: false, bruitages: false,
    scenes: [
      ...noms.map((n) => ({ type: "libre", duree: 2.5, intention: `piège ${n}`, props: { titre: SECRET }, fichier: `libres/${n}.tsx` })),
      { type: "fin", duree: 2.5, marque: "Essai", phrase: "Fin du film.", cta: "essai.example" },
    ],
  };
  writeFileSync(join(racine, "storyboard.json"), JSON.stringify(storyboard, null, 2));
  return racine;
}
