// Sonde d'une construction : dit si elle est une version publique, d'après la constante posée à la construction.
// Lancée par scripts/construire-public.ts (et les tests) sur un bundle construit avec ou sans les constantes publiques.
import { modePublic, versionPublique } from "../src/forfait/cle";
console.log(JSON.stringify({ public: versionPublique() && modePublic() }));
