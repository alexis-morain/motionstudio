// Adresses du projet, à un seul endroit. Le dépôt public reçoit l'export de `scripts/exporter-libre.ts` ; les
// versions de l'app de bureau sont ses « releases ».
export const DEPOT = "https://github.com/alexis-morain/motionstudio";
export const TELECHARGER = `${DEPOT}/releases/latest`;
export const STUDIO = "https://studio.motionstudio.morain.fr/";
/** Dons : mêmes liens que `DONS` dans src/libre.ts (tests/sponsors.test.ts le vérifie). */
const SOUTENIR = "https://github.com/sponsors/alexis-morain";
export const DONS = [
  { nom: "GitHub Sponsors", lien: SOUTENIR },
  { nom: "Ko-fi", lien: "https://ko-fi.com/alexismorain" },
  { nom: "Buy Me a Coffee", lien: "https://buymeacoffee.com/alexismorain" },
  { nom: "PayPal", lien: "https://paypal.me/alexmorain2612" },
];
export const LICENCE = `${DEPOT}/blob/main/LICENSE`;
