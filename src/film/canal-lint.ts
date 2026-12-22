// Canal de la sonde de mise en page dans la page (retour du checker, finitions web). Une scène libre écrit dans la même
// console que la sonde : une ligne « MS_LINT: » lue dans la console est forgeable (« aucun défaut »). Dans la page, la
// sonde passe donc par ce module : la page qui rend ouvre le canal avec un jeton tiré par elle et un collecteur, gardés
// dans cette fermeture (jamais dans le DOM ni sur window ; le code d'une scène n'importe que ms-kit) ; chaque mesure part
// signée de ce jeton, le collecteur refuse toute autre signature. Sans canal ouvert (rendu serveur, onBrowserLog), la
// sonde écrit dans la console, comme avant.
let canal: { jeton: string; collecteur: (mesure: unknown, jeton: string) => void } | null = null;

export function tirerJetonLint(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Ouvre le canal (un seul à la fois) ; rend sa fermeture. */
export function ouvrirCanalLint(jeton: string, collecteur: (mesure: unknown, jeton: string) => void): () => void {
  const c = { jeton, collecteur };
  canal = c;
  return () => { if (canal === c) canal = null; };
}

/** Mesure de la sonde : par le canal signé s'il est ouvert ; sinon false (l'appelant écrit dans la console). */
export function emettreMesureLint(mesure: unknown): boolean {
  if (!canal) return false;
  canal.collecteur(mesure, canal.jeton);
  return true;
}
