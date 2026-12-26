declare module "*?raw" {
  const texte: string;
  export default texte;
}

// Studio construit pour les essais (lot W7, retour du checker) : vrai seulement avec MS_ESSAIS=1 à la construction.
// Permet le faux Anthropic sur la boucle locale ; la version publique ne l'a jamais.
declare const __MS_ESSAIS__: boolean;

// Fichiers servis par Vite (adresse construite) et phonétiseur Piper en WASM (lot 0.6).
declare module "*?worker" {
  const Travailleur: new () => Worker;
  export default Travailleur;
}
declare module "*?url" {
  const adresse: string;
  export default adresse;
}
declare module "@diffusionstudio/piper-wasm/build/piper_phonemize.js" {
  const creer: (options: Record<string, unknown>) => Promise<{ callMain(args: string[]): void }>;
  export default creer;
}
