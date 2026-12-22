// Refait src/film/police-filigrane.ts : Figtree (polices/figtree/, OFL) en base64, la seule police de la pastille du
// filigrane (lot 1.3, cinquième retour du checker : jamais une police du film). Usage : bun scripts/police-filigrane.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const RACINE = join(import.meta.dir, "..");
const b64 = readFileSync(join(RACINE, "polices/figtree/figtree-variable.woff2")).toString("base64");
writeFileSync(join(RACINE, "src/film/police-filigrane.ts"), `// Fichier produit par scripts/police-filigrane.ts : Figtree variable (polices/figtree/figtree-variable.woff2, licence
// OFL, polices/figtree/OFL.txt), en base64. Police unique de la pastille du filigrane, embarquée dans le moteur : la
// police d'un film (fichier choisi par l'utilisateur) n'y est jamais employée. Ne pas modifier à la main.
export const FIGTREE_WOFF2_BASE64 = "${b64}";
`);
console.log(`src/film/police-filigrane.ts : ${b64.length} caractères`);
