// Pictos maison du kit (fonctions : le JSX ne s'évalue pas au chargement du module, avant que React soit fourni) : grille de 24, trait de 2, couleur héritée (currentColor). Dessinés pour Motion-Studio.
import type { CSSProperties, ReactNode } from "react";
import { NOMS_ICONES, type NomIcone } from "./noms-icones";

const TRACES = {
  recherche: () => <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></>,
  maison: () => <><path d="M3 11 12 3.5 21 11" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5.5h4V20" /></>,
  utilisateur: () => <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.2 4-6.5 8-6.5s7.2 2.3 8 6.5" /></>,
  equipe: () => <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6" /><path d="M15.5 5.2a3.4 3.4 0 0 1 0 6.6" /><path d="M17.5 14.6c2.2.6 3.6 2.4 4 5.4" /></>,
  reglages: () => <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  cloche: () => <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  calendrier: () => <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  horloge: () => <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  message: () => <><path d="M4 5.5h16v11H9l-5 4z" /></>,
  mail: () => <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="m3.5 7 8.5 6.5L20.5 7" /></>,
  coeur: () => <><path d="M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z" /></>,
  etoile: () => <><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" /></>,
  coche: () => <><path d="m4.5 12.5 5 5 10-11" /></>,
  croix: () => <><path d="M6 6l12 12M18 6 6 18" /></>,
  plus: () => <><path d="M12 5v14M5 12h14" /></>,
  fleche: () => <><path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5" /></>,
  graphique: () => <><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6.5" /></>,
  courbe: () => <><path d="M3.5 17.5 9 12l4 3.5 7.5-8" /><path d="M15.5 7.5h5v5" /></>,
  dossier: () => <><path d="M3 7a2 2 0 0 1 2-2h4.5l2 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  document: () => <><path d="M6 3h8.5L19 7.5V21H6z" /><path d="M14 3v5h5M9 12.5h6M9 16.5h6" /></>,
  // « fichier » : le même picto ; « document » est un mot refusé dans le code d'une scène libre (compilateur).
  fichier: () => <><path d="M6 3h8.5L19 7.5V21H6z" /><path d="M14 3v5h5M9 12.5h6M9 16.5h6" /></>,
  panier: () => <><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7" /><circle cx="9" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>,
  cadenas: () => <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  eclair: () => <><path d="M13 2.5 4.5 13.5H12L11 21.5l8.5-11H12z" /></>,
  globe: () => <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" /></>,
  lieu: () => <><path d="M12 21s-7-6.3-7-11.5a7 7 0 0 1 14 0C19 14.7 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  lien: () => <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  telechargement: () => <><path d="M12 3.5v12M7 10.5l5 5 5-5" /><path d="M4.5 20h15" /></>,
  lecture: () => <><path d="M7 4.5v15l12-7.5z" /></>,
  telephone: () => <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></>,
  ia: () => <><path d="M12 3.5 13.8 9 19.5 10.8 13.8 12.6 12 18.2 10.2 12.6 4.5 10.8 10.2 9z" /><path d="M18.5 16.5v4M16.5 18.5h4" /></>,
} satisfies Record<NomIcone, () => ReactNode>;

export const ICONES = NOMS_ICONES;
export type { NomIcone };

// Un picto du kit, à la couleur du texte qui l'entoure (ou `couleur`).
export function Icone({ nom, taille = 32, couleur, epaisseur = 2, style }: { nom: NomIcone; taille?: number; couleur?: string; epaisseur?: number; style?: CSSProperties }) {
  const trace = (TRACES[nom] ?? TRACES.etoile)();
  return (
    <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke={couleur ?? "currentColor"} strokeWidth={epaisseur}
      strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flex: "none", ...style }}>
      {trace}
    </svg>
  );
}
